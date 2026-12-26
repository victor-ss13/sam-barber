// The users of the public demo, as the example creates them
import { demoUsers } from "@/server/demo/users";
import { getPool } from "@/server/db/client";

export async function removeDemoUsers() {
  const ids = [demoUsers.admin.id, demoUsers.barber.id];
  await getPool().query("update barber set user_id = null where user_id = any($1)", [ids]);
  await getPool().query('delete from "user" where id = any($1)', [ids]);
}

// The demo barber needs a barber record (R55). Returns its id
export async function createDemoUsers() {
  await removeDemoUsers();
  for (const [role, { id, email, name }] of Object.entries(demoUsers)) {
    await getPool().query(
      `insert into "user" (id, name, email, email_verified, role, demo, updated_at)
       values ($1, $2, $3, true, $4, true, now())`,
      [id, name, email, role],
    );
  }
  const { rows } = await getPool().query(
    "insert into barber (name, user_id) values ($1, $2) returning id",
    [`Barbeiro da demo ${Math.random()}`, demoUsers.barber.id],
  );
  return rows[0].id as string;
}
