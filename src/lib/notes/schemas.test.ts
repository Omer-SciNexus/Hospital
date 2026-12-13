import { describe, expect, it } from "vitest";
import { NOTE_FIELD_MAX } from "@/config/notes";
import { correctionSchema, noteDepartment, noteSchema, signProblem } from "./schemas";

const patientId = "0193a4b2-7c1d-7e3f-8a9b-0c1d2e3f4a5b";
const base = { patientId, summary: "", diagnosis: "", treatment: "", nextSteps: "" };

describe("noteSchema", () => {
  it("accepts an empty draft and trims the text", () => {
    const parsed = noteSchema.parse({ ...base, summary: "  Chest pain at rest.  ", appointmentId: "", noteId: "" });
    expect(parsed.summary).toBe("Chest pain at rest.");
    expect(parsed.appointmentId).toBeUndefined();
    expect(parsed.noteId).toBeUndefined();
  });

  it("refuses a part that is too long", () => {
    const result = noteSchema.safeParse({ ...base, diagnosis: "x".repeat(NOTE_FIELD_MAX + 1) });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/Diagnosis is too long/);
  });

  it("refuses ids that are not ids", () => {
    expect(noteSchema.safeParse({ ...base, appointmentId: "1 OR 1=1" }).success).toBe(false);
    expect(noteSchema.safeParse({ ...base, patientId: "abc" }).success).toBe(false);
  });
});

describe("signProblem", () => {
  it("needs a summary", () => {
    expect(signProblem({ summary: "" })).toMatch(/summary/);
    expect(signProblem({ summary: "Seen today." })).toBeNull();
  });
});

describe("correctionSchema", () => {
  it("needs a short explanation", () => {
    expect(correctionSchema.safeParse({ noteId: patientId, text: "typo" }).success).toBe(false);
    expect(correctionSchema.parse({ noteId: patientId, text: "  The dose is 5 mg, not 50 mg.  " }).text).toBe("The dose is 5 mg, not 50 mg.");
  });
});

describe("noteDepartment", () => {
  it("takes the visit's department first", () => {
    expect(noteDepartment({ visitDepartment: "cardiology", chosen: "neurology", authorDepartments: ["neurology"] })).toEqual({ ok: true, department: "cardiology" });
  });

  it("uses the only department of the author", () => {
    expect(noteDepartment({ authorDepartments: ["neurology"] })).toEqual({ ok: true, department: "neurology" });
    expect(noteDepartment({ authorDepartments: [] })).toEqual({ ok: true, department: null });
  });

  it("asks to choose when the author has several, and refuses other departments", () => {
    expect(noteDepartment({ authorDepartments: ["neurology", "cardiology"] }).ok).toBe(false);
    expect(noteDepartment({ chosen: "cardiology", authorDepartments: ["neurology", "cardiology"] })).toEqual({ ok: true, department: "cardiology" });
    expect(noteDepartment({ chosen: "oncology", authorDepartments: ["neurology"] }).ok).toBe(false);
  });
});
