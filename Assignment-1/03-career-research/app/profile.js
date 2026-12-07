import * as z from "zod";
import { DEFAULT_WEEKS, MAX_WEEKS } from "./timeline.js";

const MAX_SKILLS = 40;

const requiredText = (max) =>
  z
    .string({ error: (issue) => (issue.input === undefined ? "is required" : "must be a string") })
    .trim()
    .min(1, "cannot be blank")
    .max(max, `must be ${max} characters or fewer`);

const skillName = z
  .string({ error: "must be a string" })
  .trim()
  .min(1, "cannot be blank")
  .max(60, "must be 60 characters or fewer");

const skillList = z
  .array(skillName, {
    error: (issue) =>
      issue.input === undefined ? "is required (send [] if you have no skills yet)" : "must be an array of strings",
  })
  .max(MAX_SKILLS, `can list at most ${MAX_SKILLS} skills`);

const weeks = z
  .number({ error: "must be a whole number of weeks" })
  .int("must be a whole number of weeks")
  .min(1, "must be at least 1")
  .max(MAX_WEEKS, `must be at most ${MAX_WEEKS}`);

export const profileSchema = z.object(
  {
    targetRole: requiredText(100),
    currentSkills: skillList,
    experienceLevel: requiredText(60),
    location: requiredText(100),
    weeksAvailable: weeks.optional(),
  },
  { error: "must be a JSON object" },
);

const dedupeIgnoringCase = (skills) => {
  const seen = new Set();
  return skills.filter((skill) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const parseProfile = (body) => {
  const result = profileSchema.safeParse(body);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => ({
        field: issue.path.length ? issue.path.join(".") : "body",
        message: issue.message,
      })),
    };
  }

  const { currentSkills, weeksAvailable, ...rest } = result.data;
  return {
    ok: true,
    profile: { ...rest, currentSkills: dedupeIgnoringCase(currentSkills), weeksAvailable: weeksAvailable ?? DEFAULT_WEEKS },
  };
};
