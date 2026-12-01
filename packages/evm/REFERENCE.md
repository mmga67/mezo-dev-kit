# EVM SDK reference

Use `@mezo-dev-kit/evm` to validate addresses and hexadecimal values, convert token amounts exactly,
and encode or decode EVM calls. These are local, deterministic operations: they need no wallet or
network connection.

For an address entered by a person, start with [`parseUserAddress`](#addresses).
For a decimal amount, use [`parseUnitsExact`](#token-amount-conversion). With a six-decimal asset,
`"1.25"` becomes `1_250_000n` base units. Keep that integer for calculations and format it as a
string when displaying the amount.

See the [representation contract](README.md#representation-contract) for input policy and
[application setup](../../docs/guides/MDK_CLI.md#guided-setup) for standalone artifacts.
Contributors can use [workspace setup](../../docs/reference/sdk.md).

On this page:

- [Functions](#functions)
- [Examples](#examples)
- [Errors and types](#errors-and-types)
- [ABI encoding and decoding](#abi-encoding-and-decoding)
- [Standard minimal proxy runtime](#standard-minimal-proxy-runtime)
- [Byte hashing](#byte-hashing)
- [Encoding sources](#encoding-sources)

## Functions

Signatures below omit `readonly` annotations for readability. `field?` is an optional
application-controlled error label; it never belongs to user input.

### Addresses

#### `isAddress`

Check 20-byte address shape; no checksum check or normalization.

**Call:** `isAddress(value)`

**Input → result:** `unknown → value is Address`

#### `parseAddress`

Validate RPC address representation and lowercase it.

**Call:** `parseAddress(value, field?)`

**Input → result:** `unknown → Address`

#### `parseUserAddress`

Validate user input, including ERC-55 when uppercase hex digits occur; return lowercase.

**Call:** `parseUserAddress(value, field?)`

**Input → result:** `unknown → Address`

For example, `parseUserAddress("0x1111111111111111111111111111111111111111")` returns that
lowercase address. Both address parsers reject malformed input with `InvalidAddress` and default
the error field to `"address"`. `parseUserAddress` also throws `InvalidChecksum` for an uppercase
or mixed-case input that fails its checksum. Ask the user to correct that input; lowercasing it
first would discard the check. Neither parser rejects the zero address or proves ownership.

#### `formatChecksumAddress`

Produce checksum display text from a shape-valid address.

**Call:** `formatChecksumAddress(value)`

**Input → result:** `Address → Address`

### Hashes and byte data

#### `isHash32`

Check exactly 32 bytes.

**Call:** `isHash32(value)`

**Input → result:** `unknown → value is Hash32`

#### `parseHash32`

Validate and lowercase a hash.

**Call:** `parseHash32(value, field?)`

**Input → result:** `unknown → Hash32`

#### `isHexData`

Check complete hex byte pairs, including empty `0x`.

**Call:** `isHexData(value)`

**Input → result:** `unknown → value is HexData`

#### `parseHexData`

Validate and lowercase data, preserving leading zero bytes.

**Call:** `parseHexData(value, field?)`

**Input → result:** `unknown → HexData`

### RPC quantities and integer bounds

#### `isRpcQuantity`

Check minimal unsigned RPC hex representation.

**Call:** `isRpcQuantity(value)`

**Input → result:** `unknown → value is RpcQuantity`

#### `parseRpcQuantity`

Decode an RPC quantity.

**Call:** `parseRpcQuantity(value, field?)`

**Input → result:** `unknown → bigint`

#### `toRpcQuantity`

Encode a nonnegative bigint as minimal lowercase hex.

**Call:** `toRpcQuantity(value, field?)`

**Input → result:** `bigint → RpcQuantity`

#### `parseUnsignedInteger`

Accept a nonnegative bigint or canonical decimal integer string.

**Call:** `parseUnsignedInteger(value, field?)`

**Input → result:** `unknown → bigint`

#### `isUint`

Check a decoded bigint against an unsigned Solidity width.

**Call:** `isUint(value, bits?)`

**Input → result:** `unknown → value is bigint`

#### `parseUint`

Validate a decoded unsigned bigint; default width 256.

**Call:** `parseUint(value, bits?, field?)`

**Input → result:** `unknown → bigint`

### Token amount conversion

#### `parseUnitsExact`

Convert canonical unsigned decimal text to base units without rounding.

**Call:** `parseUnitsExact(value, decimals, field?)`

**Input → result:** `unknown, number → bigint`

`decimals` must be an integer from 0 through 255; use the selected asset's verified precision.
For example, `parseUnitsExact("1.25", 6)` returns `1_250_000n`. Input must be unsigned canonical
decimal text: no whitespace, sign, leading integer zeros or exponent notation. Zero is allowed.
The result has no implicit Solidity width bound; apply `parseUint` for a uint256 input and let the
domain enforce positivity or other financial limits.

Malformed text throws `InvalidAmount`. Too many fractional digits throw `ExcessPrecision`, even
for `"1.2500000"` at six decimals. Correct the input instead of rounding silently. An invalid
precision throws `InvalidDecimals` with field `"decimals"`; amount failures use `field`, default
`"amount"`. See the [boundary example](#examples) for error handling.

#### `formatUnitsExact`

Format exact base units without localization or rounding.

**Call:** `formatUnitsExact(value, decimals)`

**Input → result:** `bigint, number → string`

Use the same precision as the parsed amount. For example, `formatUnitsExact(1_250_000n, 6)`
returns `"1.25"`; trailing fractional zeros are removed. The result is exact decimal text without
locale separators, abbreviation or exponent notation. Negative or non-bigint values throw
`InvalidAmount`; invalid precision throws `InvalidDecimals`. Formatting does not validate an
asset's identity or financial bounds.

Widths are multiples of eight from 8 through 256. Invalid widths throw even for `isUint`. Decimals
are integer configuration values from 0 through 255. Amounts are never JavaScript numbers. Parsers
reject whitespace, signs, exponents, and malformed representations. Unit parsing rejects excess
fractional digits even when those digits are zero. Unit and quantity conversion do not impose a
uint256 limit; apply `parseUint` where needed.

`0x0` is a quantity, `0x00` is byte data, and `0x` is empty byte data. Address/hash/data parsers
normalize hex digit case; predicates only narrow shape. A valid representation establishes no chain
identity or ownership.

## Examples

Convert a synthetic six-decimal amount, validate an address, and translate RPC quantities. This
example runs without RPC:

```ts
import {
  formatChecksumAddress,
  formatUnitsExact,
  parseHash32,
  parseHexData,
  parseRpcQuantity,
  parseUint,
  parseUnitsExact,
  parseUserAddress,
  toRpcQuantity,
} from "@mezo-dev-kit/evm";

const account = parseUserAddress("0x1111111111111111111111111111111111111111");

const displayAddress = formatChecksumAddress(account);

const amount = parseUint(parseUnitsExact("1.25", 6)); // 1250000n

const displayAmount = formatUnitsExact(amount, 6); // "1.25"

const blockNumber = parseRpcQuantity("0x10"); // 16n

const blockParameter = toRpcQuantity(blockNumber); // "0x10"

const data = parseHexData("0x00AB"); // "0x00ab"

const hash = parseHash32(`0x${"ab".repeat(32)}`);

export { account, displayAddress, amount, displayAmount, blockParameter, data, hash };
```

The comments show exact results: `1.25` becomes `1250000n`, while the RPC block quantity `0x10`
becomes `16n`. These representations have different purposes; hexadecimal byte data retains leading
zero bytes.

Use a domain-owned precision value for real asset amounts; six decimals above is a synthetic
conversion example.

Handle an amount-validation failure at an application boundary:

```ts
import { EvmValueError, parseUnitsExact } from "@mezo-dev-kit/evm";

export function parseAmount(input: unknown): bigint | { error: string } {
  try {
    return parseUnitsExact(input, 6, "amount");
  } catch (error) {
    if (error instanceof EvmValueError) {
      return { error: error.code };
    }

    throw error;
  }
}
```

The helper returns a stable error code for an invalid amount and preserves unexpected exceptions.
The six-decimal precision is illustrative; obtain real asset precision from its owner.

## Errors and types

`EvmValueError(code, field)` extends `Error` and exposes `code` and `field`. Branch on the class
and code, not message text. Helpers omit raw inputs; use application-controlled field labels.

| Code                                 | Meaning and caller action                                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidAddress`, `InvalidChecksum`  | Correct the address representation or user checksum; do not normalize away a failed checksum.                                    |
| `InvalidHash`, `InvalidHexData`      | Require the documented hash length or complete byte pairs; a quantity is not byte data.                                          |
| `InvalidRpcQuantity`                 | Reject nonminimal or malformed RPC quantity text and inspect the provider response.                                              |
| `InvalidInteger`                     | Supply a nonnegative integer in the documented input form and within any selected width.                                         |
| `InvalidBitWidth`, `InvalidDecimals` | Correct the caller's width or precision configuration.                                                                           |
| `InvalidAmount`, `ExcessPrecision`   | Correct the unsigned decimal input or its precision; conversion never rounds.                                                    |
| `InvalidAbi`                         | Check the exact ABI entry, argument order/types and canonical encoded payload; unsupported types cannot be coerced into support. |
| `InvalidProxyCode`                   | The bytecode is not the supported minimal-proxy runtime; use the owning contract's format.                                       |

Predicates return `false` for malformed values; `isUint` still throws `InvalidBitWidth` for invalid
configuration. Parsers throw the relevant code. ABI helpers can propagate underlying representation
codes such as `InvalidAddress`, `InvalidInteger`, `InvalidHash` or `InvalidHexData`; callers must
not assume every decoding failure is `InvalidAbi`.

At an established package boundary, use a predicate to preserve the domain's error or catch only
`EvmValueError` and translate it. Unexpected errors remain visible; Core's stage/source
classification and protocol failure codes keep their own owners. Field labels must stay under
application control.

Public value types: `Address`, `Hash32`, `HexData`, `RpcQuantity`, `EvmValueErrorCode`. The first four
are distinct branded string types. ABI types are `AbiScalar`, `AbiValue`, `AbiCodec`,
`AbiIndexedHash` and `AbiEventValue`; none exposes an Ox implementation type.

The [public export list](src/index.ts) and built declarations (`dist/index.d.ts`) define the exact
callable surface. The ABI codecs are described below. No wallet, RPC client or writer is exported.
See the [workflow examples](../../examples/README.md) for composition with the other foundational
packages.

## ABI encoding and decoding

Use the scalar helpers for addresses, booleans and integers. Use `createAbiCodec` when the ABI
includes arrays, tuples or bytes. Supply the exact ABI entry from its owning registry.

### `encodeFunctionData`

Encode a scalar function call using one explicit ABI entry, such as a registry's `balanceOf` entry.

**Call:** `encodeFunctionData(entry, args?)`

**Input → result:** Explicit function ABI and `readonly AbiScalar[]` → `HexData`.

Arguments default to `[]` and must match the entry's inputs in order. The result includes the
function selector. See the [registry-backed call example](#example-encode-a-registry-call).

### `decodeFunctionResult`

Decode return bytes against that entry's outputs; these are not transaction calldata.

**Call:** `decodeFunctionResult(entry, data)`

**Input → result:** Explicit function ABI and raw result → `readonly AbiScalar[]`, including
zero/one-output functions.

Inspect values in declared output order; small integers are also bigint. Wrong lengths, padding
or trailing bytes reject instead of returning a partial result.

### `decodeEventLog`

Decode a non-anonymous scalar event using its explicit ABI entry and RPC log data/topics.

**Call:** `decodeEventLog(entry, { data, topics })`

**Input → result:** Explicit event ABI and raw log → ordered `readonly AbiScalar[]`, or null for a
different signature.

Check for `null` before consuming the positional values. Invalid topic shape or a malformed matching
log throws; it is not evidence of an unrelated event. This validates encoding, not the emitting
address, block identity or finality; the owning reader must establish those.

`AbiScalar` is bigint, boolean or an address. Supported types are address, bool, intN and uintN
(8–256, multiples of eight). Small decoded integers become bigint. Tuples, arrays, strings, bytes,
anonymous events, wrong argument counts, malformed matching logs and noncanonical outputs throw
`EvmValueError("InvalidAbi", field)` or a specific representation error listed above. ABI ownership
remains with Contracts; no Ox type crosses the public interface.

### `createAbiCodec` — arrays, tuples and bytes

`createAbiCodec()` returns readonly `AbiCodec` with `encodeFunction(entry, args?)`,
`decodeCalldata(entry, data)`, `decodeFunction(entry, data)`,
`decodeEvent(entry, { data, topics })`, and `decodeEventWithHashes(entry, { data, topics })`. These
methods use positional `AbiValue` tuples/arrays, bigint integers, booleans and hex data. The
extended codec supports address, bool, intN/uintN, bytes/bytesN, and nested fixed/dynamic arrays and
tuples. The scalar functions above remain compatible. Strings and anonymous events are rejected.
`decodeEvent` also rejects indexed bytes, arrays and tuples. A different event signature returns
`null`; malformed matching data throws an `EvmValueError`.

Construction accepts no configuration, performs no I/O and returns a frozen codec. Invalid
definitions and values fail when a method is called. These methods preserve representation errors
from their primitive validators as described under [errors and types](#errors-and-types).

### `codec.encodeFunction` — construct calldata

**Call:** `codec.encodeFunction(entry, args?) → HexData`

Supply one explicit function entry and positional `AbiValue[]`; omitted arguments mean `[]`.
Tuples and arrays remain positional arrays, not objects keyed by ABI names. The result contains
the selector and canonical argument encoding. Unsupported types, incorrect counts, invalid values
and the bounds below reject. See the [round-trip example](#example-inspect-encoded-arguments).

### `codec.decodeFunction` — read return values

**Call:** `codec.decodeFunction(entry, data) → readonly AbiValue[]`

Supply the explicit function entry and raw return bytes. The result always follows output order,
including `[]` for no outputs and an array for a single output. Use `decodeCalldata` for inputs.
Noncanonical offsets, padding, trailing bytes and values outside the supported bounds reject.

### `codec.decodeEvent` — read event values

**Call:** `codec.decodeEvent(entry, { data, topics }) → readonly AbiValue[] | null`

Supply a non-anonymous event entry and raw RPC log fields. A valid but different signature returns
`null`; a matching event returns values in input order, combining indexed topics and non-indexed
data. Missing or malformed topics reject. Indexed bytes, arrays and tuples require
`decodeEventWithHashes`, because their original values cannot be decoded from the topic.

### `codec.decodeCalldata` — inspect call arguments

**Call:** `codec.decodeCalldata(entry, data) → readonly AbiValue[]`

`decodeCalldata` returns the declared input arguments, including an empty array for a zero-argument
call. It verifies the exact function selector, canonical offsets/padding, argument values and
absence of trailing data. `decodeFunction` continues to decode return data; the two methods are not
interchangeable.

### `codec.decodeEventWithHashes` — retain indexed hashes

**Call:** `codec.decodeEventWithHashes(entry, { data, topics }) → readonly AbiEventValue[] | null`

`decodeEventWithHashes` returns positional `AbiEventValue` entries. Ordinary fields remain
`AbiValue`; indexed bytes, arrays and tuples become a frozen `AbiIndexedHash` object
`{ kind: "indexed-hash", hash: Hash32 }`. The hash does not reveal or authenticate a preimage. The
consuming protocol must establish the appropriate indexed-event encoding and compare its
independently obtained value under the
[Solidity indexed-event encoding](https://docs.solidity.org/en/latest/abi-spec.html#encoding-of-indexed-event-parameters).
A fixed `bytes32` field remains plain hex data. Event topics are bounded to four, including the
signature. Custom `AbiCodec` implementations must provide all five methods, including
`decodeCalldata` and `decodeEventWithHashes`.

Runtime bounds are eight levels of nesting, 128 parameters/components, 4,096 array items and a 1 MiB
payload, with a conservative aggregate work bound checked before encoding allocation. Return values
must have canonical ABI encoding, including padding and trailing data. Field names do not become
object keys: tuples always use declared positional order. ABI identity still belongs to Contracts;
validation does not establish protocol semantics.

Each call revalidates its ABI definition and values; mutable caller definitions are not cached.
Decoders normalize values once, then verify their canonical encoding. This preserves the same
size/work bounds and lowercase address results without repeated definition or checksum work.

### Example: inspect encoded arguments

Encode an approval and decode its arguments again. Supply a previously verified spender address;
this excerpt constructs bytes without submitting them:

```ts
import { createAbiCodec } from "@mezo-dev-kit/evm";
import { getTokenInterface } from "@mezo-dev-kit/contracts";

const codec = createAbiCodec();

const approve = getTokenInterface().find(
  (entry) => entry.type === "function" && entry.name === "approve",
);

if (!approve) {
  throw new Error("missing canonical approve ABI");
}

declare const verifiedSpender: `0x${string}`;

const calldata = codec.encodeFunction(approve, [verifiedSpender, 12n]);

const argumentsFromTransaction = codec.decodeCalldata(approve, calldata);

console.log(calldata, argumentsFromTransaction);
```

`argumentsFromTransaction` contains the spender and `12n` in ABI order. Encoding a call does not
check the spender’s protocol role or grant token permission.

### Example: encode a registry call

Prepare a `balanceOf` call using the registry ABI, then decode a response supplied by your RPC
integration. The block and address below are illustrative:

```ts
import { resolveContract } from "@mezo-dev-kit/contracts";
import { encodeFunctionData, decodeFunctionResult } from "@mezo-dev-kit/evm";

const token = resolveContract({
  contractId: "musd.token",
  networkId: "mezo-mainnet",
  blockNumber: 12_000_000n,
});

const abi = token.readAbi.find((entry) => entry.type === "function" && entry.name === "balanceOf");

if (!abi) {
  throw new Error("missing canonical balanceOf ABI");
}

export const data = encodeFunctionData(abi, ["0x0000000000000000000000000000000000000001"]);

declare const resultFromRpc: unknown;

export const [balance] = decodeFunctionResult(abi, resultFromRpc);
```

`data` is calldata for the provider; `balance` is the decoded bigint result. The example does not
issue the RPC request, and a real read must use the selected deployment and coordinate.

## Standard minimal proxy runtime

### `parseMinimalProxyImplementation`

`parseMinimalProxyImplementation(value: unknown): Address` accepts only the 45-byte
[standard ERC-1167 runtime](https://eips.ethereum.org/EIPS/eip-1167#specification) and returns the
embedded implementation address in lowercase. It rejects creation bytecode, appended bytes, vanity
optimizations and other proxy formats with `EvmValueError('InvalidProxyCode')`; malformed hex
retains `InvalidHexData`. This is representation validation. The caller must check nonzero/live
code, expected implementation identity, factory mappings and protocol ownership.

## Byte hashing

### `keccak256`

`keccak256(value: unknown): Hash32` hashes validated hexadecimal bytes with Ethereum Keccak-256.
Empty bytes are valid; text, odd-length hex and non-hex characters are rejected with
`InvalidHexData`. This does not encode text or ABI values, and is distinct from standardized
SHA3-256. Protocols own mapping keys and storage-layout identity; this helper owns only byte
hashing.

Hash an empty byte sequence locally:

```ts
import { keccak256 } from "@mezo-dev-kit/evm";

const emptyDigest = keccak256("0x");

console.log(emptyDigest);
```

`emptyDigest` is a 32-byte Keccak-256 hash. The input `0x` means zero bytes, rather than the two
text characters “0x”.

### `sha256`

`sha256(value: unknown): Hash32` synchronously hashes validated hexadecimal bytes or a
`Uint8Array` with SHA-256 in Node and the browser. Empty bytes and leading zero bytes are
preserved. The result is lowercase hexadecimal with a `0x` prefix. Text, arrays, other typed
arrays, odd-length hex and non-hex characters are rejected with `InvalidHexData`.

Encode text explicitly as UTF-8 when its digest is required:

```ts
import { sha256 } from "@mezo-dev-kit/evm";

const codeDigest = sha256("0x616263");
const textDigest = sha256(new TextEncoder().encode("abc"));

console.log(codeDigest === textDigest); // true: both inputs contain the same bytes
```

This primitive does not select an identity algorithm or serialize protocol data. Preserve the
owning format when comparing stored digests: existing runtime-code and event-checkpoint
SHA-256 strings omit the `0x` prefix, so their callers use `.slice(2)`. SHA-256 and Keccak-256
are different algorithms and cannot substitute for each other.

## Encoding sources

[RPC value encoding](https://eips.ethereum.org/EIPS/eip-1474#value-encoding),
[ERC-55](https://eips.ethereum.org/EIPS/eip-55), and [Ox](https://oxlib.sh/) describe the underlying
representations and implementation. These sources do not establish Mezo deployment identity or
provider capability.
