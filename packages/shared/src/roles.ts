import { z } from "zod";

export const Role = z.enum(["teacher", "principal", "school_admin", "platform_admin"]);
export type Role = z.infer<typeof Role>;

// What we store on each user's sign-in token.
export type UserClaims = {
  role: Role;
  schoolId: string | null; // null only for platform_admin
};