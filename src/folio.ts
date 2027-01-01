import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  IsString,
  Length,
  Matches,
  Min,
  IsOptional,
  IsInt,
  IsIn,
} from "class-validator";
import {
  Archive,
  model,
  Position,
  collection,
  analyse,
  remaining,
} from "./evidence";
export class Login {
  @IsIn(["curator", "examiner", "historian"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) version!: number;
  @IsIn(["open", "authorise", "record", "revise", "submit", "publish"])
  action!: string;
  @IsOptional() @IsString() test?: string;
  @IsOptional() @IsIn(["yes", "no", "blank"]) answer?: string;
  @IsOptional() @IsString() reason?: string;
}
export type State = Position & {
  archive?: Archive;
  phase: string;
  version: number;
  pending: string;
};
export function opening(): State {
  return {
    archive: { collection, model },
    phase: "Sealed",
    version: 0,
    pending: "",
    budget: collection.budget,
    readings: [],
  };
}
export function decide(before: State, c: Command, actor: string) {
  const role =
    c.action === "record" || c.action === "revise"
      ? "examiner"
      : c.action === "publish"
        ? "historian"
        : "curator";
  const fields: Record<string, string[]> = {
    open: [],
    authorise: ["test"],
    record: ["test", "answer"],
    revise: ["test", "answer", "reason"],
    submit: [],
    publish: [],
  };
  const allowed = fields[c.action];
  if (
    !allowed ||
    ["test", "answer", "reason"].some((k) =>
      allowed.includes(k)
        ? typeof (c as any)[k] !== "string" || !(c as any)[k].trim()
        : (c as any)[k] !== undefined,
    ) ||
    (c.answer && !["yes", "no", "blank"].includes(c.answer)) ||
    (c.test && !collection.tests.some((t) => t.id === c.test))
  )
    throw new BadRequestException("Invalid action fields");
  if (actor !== role) throw new ForbiddenException();
  if (c.version !== before.version)
    throw new ConflictException("Version conflict");
  const s = structuredClone(before);
  if (s.phase === "Sealed" && c.action === "open") s.phase = "Study";
  else if (s.phase === "Study" && c.action === "authorise") {
    const t = remaining(s).find((t) => t.id === c.test);
    if (!t || !analyse(s.readings).total)
      throw new ConflictException("Inspection unavailable");
    s.pending = t.id;
    s.budget -= t.cost;
    s.phase = "Pending";
  } else if (s.phase === "Pending" && c.action === "record") {
    if (
      !c.answer ||
      c.test !== s.pending ||
      (c.answer === "blank" && s.readings.some((x) => x.answer === "blank"))
    )
      throw new BadRequestException("Check pending inspection");
    s.readings.push({ test: s.pending, answer: c.answer, revision: 1 });
    s.pending = "";
    s.phase = "Study";
  } else if (s.phase === "Study" && c.action === "revise") {
    const r = s.readings.find((x) => x.test === c.test);
    if (
      !r ||
      r.answer === "blank" ||
      c.answer === "blank" ||
      r.answer === c.answer ||
      !c.answer ||
      !c.reason?.trim()
    )
      throw new BadRequestException("Reading and reason required");
    r.answer = c.answer;
    r.revision++;
  } else if (c.action === "submit" && s.phase === "Study") s.phase = "Review";
  else if (c.action === "publish" && s.phase === "Review")
    s.phase = "Published";
  else throw new ConflictException("Action unavailable");
  s.version++;
  return s;
}
export function view(s: State) {
  const f = analyse(s.readings);
  const consumed = collection.tests
    .filter(
      (t) => t.id === s.pending || s.readings.some((r) => r.test === t.id),
    )
    .flatMap((t) => t.patches);
  return {
    ...s,
    modelRevision: model.version,
    collectionRevision: require("node:crypto")
      .createHash("sha256")
      .update(JSON.stringify(collection))
      .digest("hex")
      .slice(0, 12),
    freePatches: [
      ...new Set(collection.tests.flatMap((t) => t.patches)),
    ].filter((p) => !consumed.includes(p)),
    label:
      f.verdict +
      " · " +
      (f.verdict === "Disputed"
        ? f.witnesses.map((w) => w?.key).join(" versus ")
        : "Evidence: " +
          (f.proof?.minimum?.tests.join(", ") || "opening rules and cards")) +
      ". This describes the surviving texts. It does not establish who gave the order.",
    available:
      s.phase === "Study" && f.total ? remaining(s).map((t) => t.id) : [],
    finding: f,
  };
}
