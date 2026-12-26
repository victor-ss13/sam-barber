// R106: the two users of the public demo, apart from any real one. They have no password and
// never get one. The ids are fixed, so that they survive the daily cleaning
export const demoUsers = {
  admin: {
    id: "de000000-0000-4000-8000-000000000001",
    email: "demo-admin@example.com",
    name: "Admin da demonstração",
  },
  barber: {
    id: "de000000-0000-4000-8000-000000000002",
    email: "demo-barbeiro@example.com",
    name: "Caio",
  },
} as const;

export const demoSessionMinutes = 120; // R106, from the entry. Not renewed by use
