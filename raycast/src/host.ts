import { execFile } from "child_process";
import { existsSync } from "fs";
import { connect } from "net";
import { homedir, userInfo } from "os";
import { join } from "path";

const SOCKET = join(homedir(), ".apw-next/host.sock");
const PLIST = join(homedir(), "Library/LaunchAgents/com.zeev.apw-next.plist");
const JOB = `gui/${userInfo().uid}/com.zeev.apw-next`;

export type HostStatus = "ready" | "unpaired" | "pairing" | "busy" | "starting" | "down" | "error";
export type Fill = { running: boolean; done: number; total: number; added: number; dropped: number; error?: string };
export type State = { status: HostStatus; fill?: Fill };

function ask<T>(message: Record<string, string>, timeout: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let text = "";
    const socket = connect(SOCKET, () => socket.write(`${JSON.stringify(message)}\n`));
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("busy"));
    }, timeout);
    socket
      .setEncoding("utf8")
      .on("data", (d) => (text += d))
      .on("error", () => reject(new Error("down")))
      .on("close", () => {
        clearTimeout(timer);
        try {
          const reply = JSON.parse(text);
          if (reply.error) reject(new Error(reply.error));
          else resolve(reply.result);
        } catch {
          reject(new Error("down"));
        }
      });
  });
}

export async function hostState(): Promise<State> {
  try {
    return await ask<State>({ cmd: "status" }, 7000);
  } catch (e) {
    const { message } = e as Error;
    return { status: message === "down" || message === "busy" ? message : "error" };
  }
}

/** Brings the list up to date for a site, and returns the keys of all it matched. */
export const learn = async (url: string) => (await ask<{ keys: string[] }>({ cmd: "learn", url }, 40_000)).keys;
/** Opens Apple's Passwords app, searching for this site. */
export const openInPasswords = (url: string) => ask<{ ok: true }>({ cmd: "open", url }, 10_000);
/** Starts asking Apple about every site Brave knows. The host carries on when Raycast closes. */
export const fillFromBrave = () => ask<Fill>({ cmd: "fill" }, 10_000);
export const getPassword = async (url: string, username: string) =>
  (await ask<{ password: string }>({ cmd: "password", url, username }, 70_000)).password;
export const getCode = async (url: string, username: string) =>
  (await ask<{ code: string }>({ cmd: "code", url, username }, 70_000)).code;
export const requestPin = () => ask<{ ok: true; already?: boolean }>({ cmd: "pairStart" }, 15_000);
export const sendPin = (pin: string) => ask<{ ok: true }>({ cmd: "pairPin", pin }, 15_000);

const launchctl = (...args: string[]) =>
  new Promise<boolean>((resolve) => execFile("/bin/launchctl", args, (error) => resolve(!error)));

/** The job is gone after a logout, so it may have to be loaded again. */
export async function startHost(): Promise<void> {
  if (!existsSync(PLIST)) throw new Error("The password host isn't installed");
  const started = (await launchctl("print", JOB))
    ? await launchctl("kickstart", JOB)
    : await launchctl("bootstrap", JOB.slice(0, JOB.lastIndexOf("/")), PLIST);
  if (!started) throw new Error("macOS could not start the password host");
}

/** What to tell the person when a request fails. */
export function explain(error: unknown): string {
  const message = (error as Error).message;
  const known: Record<string, string> = {
    unpaired: "Not paired with Apple Passwords",
    down: "The password host is not running",
    busy: "Apple Passwords is busy",
    starting: "The password host is still starting",
    gone: "Deleted in Apple Passwords, so it left this list",
    "not found": "Apple Passwords has nothing for this login",
  };
  return known[message] ?? message;
}
