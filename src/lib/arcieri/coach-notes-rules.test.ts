import assert from "node:assert/strict";
import test from "node:test";
import { NOTE_MAX, cleanNoteBody, noteEnd, noteItem, noteSnippet } from "./coach-notes-rules.ts";

test("a note needs some text", () => {
  assert.throws(() => cleanNoteBody(""), /Scrivi la nota/);
  assert.throws(() => cleanNoteBody("   \n  "), /Scrivi la nota/);
  assert.throws(() => cleanNoteBody(undefined), /Scrivi la nota/);
  assert.equal(cleanNoteBody("  Gomito più alto all'ancoraggio.  "), "Gomito più alto all'ancoraggio.");
});

test("a note is at most 500 characters", () => {
  assert.equal(NOTE_MAX, 500);
  assert.equal(cleanNoteBody("a".repeat(500)).length, 500);
  assert.throws(() => cleanNoteBody("a".repeat(501)), /Massimo 500 caratteri/);
});

test("a note belongs to exactly one training or one gesture analysis", () => {
  assert.deepEqual(noteItem({ sessionId: 12 }), { sessionId: 12, gestureId: null });
  assert.deepEqual(noteItem({ gestureId: "7" }), { sessionId: null, gestureId: 7 });
  assert.throws(() => noteItem({}), /Manca l'allenamento/);
  assert.throws(() => noteItem({ sessionId: 3, gestureId: 4 }), /Manca l'allenamento/);
  assert.throws(() => noteItem({ sessionId: -2 }), /Manca l'allenamento/);
});

test("the volley is optional and only whole numbers count", () => {
  assert.equal(noteEnd({}), null);
  assert.deepEqual(noteEnd({ block: 0, end: 2 }), { block: 0, end: 2 });
  assert.equal(noteEnd({ block: 0 }), null);
  assert.equal(noteEnd({ block: 1.5, end: 2 }), null);
  assert.equal(noteEnd({ block: -1, end: 2 }), null);
});

test("the notice shows the start of the note", () => {
  assert.equal(noteSnippet("Breve."), "Breve.");
  const long = noteSnippet("x".repeat(200));
  assert.equal(long.length, 120);
  assert.ok(long.endsWith("…"));
});
