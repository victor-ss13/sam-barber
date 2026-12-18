export const roles = ["admin", "barber", "customer"] as const;

export type Role = (typeof roles)[number];

export const staffRoles: readonly Role[] = ["admin", "barber"];
