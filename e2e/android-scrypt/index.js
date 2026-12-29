// A small app that runs the scrypt vectors through the app's own interface and
// the native module, in a release build on Hermes. docs/security/test-vectors/README.md.
import { registerRootComponent, requireNativeModule } from "expo";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import published from "../../docs/security/test-vectors/opaque-published.json";
import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import { stretchOprfOutput } from "../../src/security/opaque-key-stretching";
import { scryptBytes } from "../../src/security/platform-scrypt";

const TAG = "SCRYPT_DEVICE_TEST";
const ascii = (text) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));

const errorCode = async (work) => {
  try {
    await work();
    return "no error";
  } catch (error) {
    return error.code;
  }
};

const checks = [
  ["the vector files are complete", async () => published.rfc7914.length === 3 && vectors.stretch.length === 2],
  ...published.rfc7914.map(({ id, passphrase, salt, N, r, p, output }) => [
    `RFC 7914 ${id}`,
    async () =>
      toHex(await scryptBytes(ascii(passphrase), ascii(salt), { N, r, p, length: 64 })) === output,
  ]),
  ...vectors.stretch.map(({ oprfOutputHex, outputHex }, index) => [
    `profile 1, vector ${index + 1}`,
    async () => toHex(await stretchOprfOutput(1, fromHex(oprfOutputHex))) === outputHex,
  ]),
  [
    "two runs at once give both results",
    async () => {
      const outputs = await Promise.all(
        vectors.stretch.map(({ oprfOutputHex }) => stretchOprfOutput(1, fromHex(oprfOutputHex))),
      );
      return outputs.every((output, index) => toHex(output) === vectors.stretch[index].outputHex);
    },
  ],
  [
    "the JavaScript thread stays free",
    async () => {
      let ticks = 0;
      const timer = setInterval(() => ticks++, 5);
      await stretchOprfOutput(1, new Uint8Array(32));
      clearInterval(timer);
      return ticks >= 3;
    },
  ],
  [
    // Past the interface, which lets one run at a time.
    "two native runs side by side give both results",
    async () => {
      const [, second, third] = published.rfc7914;
      const outputs = await Promise.all(
        [second, third].map(({ passphrase, salt, N, r, p }) =>
          scryptBytes(ascii(passphrase), ascii(salt), { N, r, p, length: 64 }),
        ),
      );
      return toHex(outputs[0]) === second.output && toHex(outputs[1]) === third.output;
    },
  ],
  [
    "the queue that the Expo modules share stays free",
    async () => {
      let finished = false;
      const run = stretchOprfOutput(1, new Uint8Array(32)).then(() => {
        finished = true;
      });
      // Lets the stretching reach the native side first.
      await new Promise((resolve) => setTimeout(resolve, 20));
      await requireNativeModule("ExponentConstants").getWebViewUserAgentAsync();
      const overtook = !finished;
      await run;
      return overtook;
    },
  ],
  [
    "an unknown profile is refused",
    async () =>
      (await errorCode(() => stretchOprfOutput(255, new Uint8Array(32)))) === "unsupported-profile",
  ],
  [
    // 512 MiB and a little: over Conscrypt's own limit, so nothing is allocated.
    "too little memory is an error of its own",
    async () =>
      (await errorCode(() =>
        scryptBytes(ascii("a"), new Uint8Array(16), { N: 2 ** 19, r: 8, p: 1, length: 32 }),
      )) === "insufficient-memory",
  ],
  [
    "input that is not ASCII is refused",
    async () =>
      (await errorCode(() =>
        scryptBytes(new Uint8Array([200]), new Uint8Array(16), { N: 16, r: 1, p: 1, length: 32 }),
      )) === "unavailable",
  ],
];

async function runChecks() {
  let passed = 0;
  for (const [name, check] of checks) {
    let result;
    try {
      result = (await check()) ? "ok" : "MISMATCH";
    } catch (error) {
      result = `ERROR ${error.code ?? error.name}`;
    }
    if (result === "ok") passed++;
    console.log(`${TAG} ${result}: ${name}`);
  }
  const verdict = passed === checks.length ? "passed" : "failed";
  console.log(`${TAG} ${verdict}: ${passed} of ${checks.length}`);
  return verdict;
}

function App() {
  const [verdict, setVerdict] = useState("running");
  useEffect(() => {
    void runChecks().then(setVerdict);
  }, []);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" }}>
      <Text style={{ color: "#111" }}>{verdict}</Text>
    </View>
  );
}

registerRootComponent(App);
