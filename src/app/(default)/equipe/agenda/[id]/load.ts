// What the details and the page of the cancellation read, with the same check of who is looking
import { cache } from "react";
import { requireViewer } from "@/app/_auth/require-viewer";
import { staffRoles } from "@/server/auth/roles";
import { findAgendaItem } from "@/server/booking/agenda";
import { getDb } from "@/server/db/client";
import { isId } from "@/server/input";

export type ItemProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ barbeiro?: string | string[] }>;
};

// One check and one reading per request, shared by the title and the page
export const loadItem = cache(async (id: string) => {
  const viewer = await requireViewer("/equipe/agenda/[id]", staffRoles, "visitor");
  const now = new Date();
  return { viewer, now, item: await findAgendaItem(getDb(), viewer, id, now) };
});

// The barber whose list the admin was seeing, to go back to it
export const listOf = (barbeiro: string | string[] | undefined) =>
  typeof barbeiro === "string" && isId(barbeiro) ? barbeiro : undefined;
