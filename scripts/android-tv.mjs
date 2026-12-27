// Build and install the Android TV app.
//   npm run apk                          -> release/SiamSetthi-TV.apk
//   npm run apk:install -- 192.168.1.50  -> puts it on that TV over the network (ADB must be on, see docs)
//   npm run apk:pair -- 192.168.1.50:37123 123456   -> once, for TVs that only offer "Wireless debugging"
//   npm run apk:install                  -> uses the TV or emulator that is already connected
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const APP = join(ROOT, "apps/androidtv");
const APK = join(ROOT, "release/SiamSetthi-TV.apk");
const windows = process.platform === "win32";
const fail = (message) => {
  console.error(`\n✗ ${message}`);
  process.exit(1);
};
const first = (...paths) => paths.find((p) => p && existsSync(p));

const sdk = first(
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Android/Sdk"),
  join(homedir(), "Android/Sdk"),
  join(homedir(), "Library/Android/sdk")
);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: ROOT, shell: windows && !command.endsWith(".exe"), ...options });
  if (result.status !== 0) fail(`${command} ${args.join(" ")} failed`);
}

function build() {
  if (!sdk) fail("Android SDK not found. Install Android Studio, or set ANDROID_HOME.");
  const java = first(process.env.JAVA_HOME, "C:/Program Files/Android/Android Studio/jbr", "/opt/android-studio/jbr", "/Applications/Android Studio.app/Contents/jbr/Contents/Home");
  if (!java) fail("Java not found. Install Android Studio, or set JAVA_HOME to a JDK 17+.");
  for (const app of ["tv", "phone"]) run("npm", ["run", "build", "--workspace", `@siamsetthi/${app}`]);
  run(windows ? ".\\gradlew.bat" : "./gradlew", ["assembleRelease"], { cwd: APP, env: { ...process.env, JAVA_HOME: java, ANDROID_HOME: sdk } });
  mkdirSync(join(ROOT, "release"), { recursive: true });
  copyFileSync(join(APP, "app/build/outputs/apk/release/app-release.apk"), APK);
  console.log(`\n✓ ${APK} (${(statSync(APK).size / 1e6).toFixed(1)} MB)`);
}

const adb = first(sdk && join(sdk, windows ? "platform-tools/adb.exe" : "platform-tools/adb"));
// Our own adb server port, so another adb version already running on this computer is left alone.
const env = { ...process.env, ANDROID_ADB_SERVER_PORT: process.env.ANDROID_ADB_SERVER_PORT ?? "5041" };

function pair(address, code) {
  if (!adb) fail("adb not found in the Android SDK (platform-tools).");
  if (!address?.includes(":") || !code) fail('Use: npm run apk:pair -- <ip:port> <code>, both shown on the TV under "Pair device with pairing code".');
  run(adb, ["pair", address, code], { env });
  console.log("\nNow run: npm run apk:install -- <the ip:port shown on the main Wireless debugging screen>");
}

function install(ip) {
  if (!adb) fail("adb not found in the Android SDK (platform-tools).");
  if (!existsSync(APK)) build();
  const ask = (...args) => spawnSync(adb, args, { env, encoding: "utf8" });
  let target = [];
  if (ip) {
    const address = ip.includes(":") ? ip : `${ip}:5555`;
    console.log(`Connecting to ${address} — if the TV asks to allow debugging, choose "Always allow".`);
    let state = "";
    for (const end = Date.now() + 40_000; Date.now() < end && state !== "device"; ) {
      const answer = ask("connect", address).stdout;
      if (/cannot connect|failed to connect|failed to resolve/.test(answer)) break;
      state = ask("-s", address, "get-state").stdout.trim();
      if (state !== "device") Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    }
    if (state !== "device") fail(`Can't reach ${address}. Check the IP and that debugging is on (docs/SETUP-TCL-GOOGLE-TV.md).`);
    target = ["-s", address];
  }
  run(adb, [...target, "install", "-r", APK], { env });
  run(adb, [...target, "shell", "am", "start", "-n", "com.siamsetthi.tv/.MainActivity"], { env });
  console.log("\n✓ Installed. เศรษฐีสยาม is now in the TV's app list.");
}

const [command, argument, code] = process.argv.slice(2);
if (command === "build") build();
else if (command === "install") install(argument);
else if (command === "pair") pair(argument, code);
else fail("Use: android-tv.mjs build | install [tv-ip] | pair <ip:port> <code>");
