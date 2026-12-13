import "../firebaseAdmin";
import { getAuth } from "firebase-admin/auth";
import { Role, type UserClaims } from "@edu/shared";

// Usage: npm run set-role -- <email> <role> [schoolId]
const [email, roleArg, schoolId] = process.argv.slice(2);

if (!email || !roleArg) {
  console.error("Usage: npm run set-role -- <email> <role> [schoolId]");
  process.exit(1);
}

const role = Role.parse(roleArg);
if (role !== "platform_admin" && !schoolId) {
  console.error(`A ${role} needs a schoolId, e.g. SCH-TEST`);
  process.exit(1);
}

const claims: UserClaims = { role, schoolId: role === "platform_admin" ? null : schoolId };
const user = await getAuth().getUserByEmail(email);
await getAuth().setCustomUserClaims(user.uid, claims);

console.log(`Done: ${email} is now ${role}${claims.schoolId ? ` at ${claims.schoolId}` : ""}.`);
console.log("They must sign out and back in for it to take effect.");