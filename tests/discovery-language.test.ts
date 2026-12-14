import test from "node:test";
import assert from "node:assert/strict";
import {
  languageCodes,
  marketLanguage,
  nicheNames,
  searchPhrase,
} from "../lib/discovery/language";
import { discoveryQuerySchema } from "../lib/discovery/types";
import { lookupCategory } from "../lib/server/discovery-open-map";
import { extractBusinessContacts } from "../lib/research/contacts-server";

test("all translated suggestions map back to the same directory and OSM tags", () => {
  assert.equal(nicheNames.length, 16);
  for (const name of nicheNames) {
    for (const code of languageCodes) {
      const local = searchPhrase(name, "US", code);
      assert.deepEqual(lookupCategory(local), lookupCategory(name), local);
    }
  }
  assert.equal(lookupCategory("Clinica odontologica").directory, "dentist");
  assert.equal(lookupCategory("Zahnärzte").directory, "dentist");
});

test("regional terms, manual override, unknown niche and language validation", () => {
  assert.equal(searchPhrase("plumber", "ES"), "fontanero");
  assert.equal(searchPhrase("Plumbing", "MX"), "plomero");
  assert.equal(searchPhrase("fontanero", "PT"), "canalizador");
  assert.equal(searchPhrase("Plumbers", "BR"), "encanador");
  assert.equal(searchPhrase("Dentists", "BR"), "dentista");
  assert.equal(searchPhrase("Dentists", "BR", "de"), "Zahnarzt");
  assert.equal(searchPhrase("Dentists", "BR", "en"), "Dentists");
  assert.equal(
    searchPhrase("Dentists without booking", "FR"),
    "Dentists without booking",
  );
  assert.equal(marketLanguage("PA"), "es");
  assert.equal(marketLanguage("CA", "fr"), "fr");
  assert.equal(marketLanguage("US"), "en");
  assert.throws(() =>
    discoveryQuerySchema.parse({
      industry: "dentist",
      city: "Austin",
      language: "invalid",
    }),
  );
});

test("contact pages and role addresses in local languages retain the public mailbox rule", () => {
  const contacts = extractBusinessContacts(
    Buffer.from(
      '<a href="/pt/fale-conosco">Contato</a><a href="mailto:contato@empresa.com">Contato</a><a href="mailto:fernando@empresa.com">Fernando</a>',
    ),
    "https://empresa.com/",
    new Date().toISOString(),
  );
  assert.deepEqual(contacts.map((c) => c.value).sort(), [
    "contato@empresa.com",
    "https://empresa.com/pt/fale-conosco",
  ]);
});
