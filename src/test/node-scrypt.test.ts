import { scryptBytes } from "./node-scrypt";

it("gives the second value of RFC 7914, section 12", async () => {
  const text = (value: string) => new Uint8Array(Buffer.from(value));
  const cost = { N: 1024, r: 8, p: 16, length: 64 };
  const key = await scryptBytes(text("password"), text("NaCl"), cost);
  expect(Buffer.from(key).toString("hex")).toBe(
    "fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b373162" +
      "2eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640",
  );
});
