import { describe, expect, it } from "vitest";
import { MESSAGE_MAX } from "@/config/messages";
import { isUnread, newConversationSchema, patientDepartments, replySchema, staffCanRead, waitsForAnswer } from "./rules";

const id = "0193a4b2-7c1d-7e3f-8a9b-0c1d2e3f4a5b";

describe("newConversationSchema", () => {
  it("trims and accepts a normal message", () => {
    const parsed = newConversationSchema.parse({ department: "cardiology", subject: "  Question about my tablets ", body: " Can I take them with food? " });
    expect(parsed.subject).toBe("Question about my tablets");
    expect(parsed.body).toBe("Can I take them with food?");
  });

  it("needs a department, a subject and a message", () => {
    expect(newConversationSchema.safeParse({ department: "", subject: "Hello", body: "Hi" }).error?.issues[0]?.message).toMatch(/department/);
    expect(newConversationSchema.safeParse({ department: "cardiology", subject: "a", body: "Hi" }).error?.issues[0]?.message).toMatch(/subject/);
    expect(newConversationSchema.safeParse({ department: "cardiology", subject: "Hello", body: "   " }).error?.issues[0]?.message).toMatch(/write a message/);
  });

  it("refuses a message that is too long", () => {
    expect(replySchema.safeParse({ conversationId: id, body: "x".repeat(MESSAGE_MAX + 1) }).success).toBe(false);
    expect(replySchema.safeParse({ conversationId: "nope", body: "Hi" }).success).toBe(false);
  });
});

describe("patientDepartments", () => {
  it("joins care and visits, without doubles", () => {
    expect(patientDepartments({ care: ["neurology"], visits: ["cardiology", "neurology"] })).toEqual(["cardiology", "neurology"]);
    expect(patientDepartments({ care: [], visits: [] })).toEqual([]);
  });
});

describe("staffCanRead", () => {
  it("only their own departments", () => {
    expect(staffCanRead("cardiology", ["cardiology", "neurology"])).toBe(true);
    expect(staffCanRead("oncology", ["cardiology"])).toBe(false);
    expect(staffCanRead("cardiology", [])).toBe(false);
  });
});

describe("waitsForAnswer", () => {
  it("open, and the patient wrote last", () => {
    expect(waitsForAnswer({ closedAt: null, lastAuthorRole: "patient" })).toBe(true);
    expect(waitsForAnswer({ closedAt: null, lastAuthorRole: "family" })).toBe(true);
    expect(waitsForAnswer({ closedAt: null, lastAuthorRole: "nurse" })).toBe(false);
    expect(waitsForAnswer({ closedAt: new Date(), lastAuthorRole: "patient" })).toBe(false);
  });
});

describe("isUnread", () => {
  const at = new Date("2026-12-13T10:00:00Z");
  it("new when someone else wrote after I last looked", () => {
    expect(isUnread({ lastMessageAt: at, lastFromMe: false, readAt: null })).toBe(true);
    expect(isUnread({ lastMessageAt: at, lastFromMe: false, readAt: new Date("2026-12-13T09:00:00Z") })).toBe(true);
    expect(isUnread({ lastMessageAt: at, lastFromMe: false, readAt: at })).toBe(false);
    expect(isUnread({ lastMessageAt: at, lastFromMe: true, readAt: null })).toBe(false);
  });
});
