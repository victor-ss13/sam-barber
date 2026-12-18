import { getAuth } from "@/server/auth";
import { handleAuthRequest } from "@/server/http/auth-handler";

const handler = (request: Request) => handleAuthRequest(getAuth, request);

export { handler as GET, handler as POST };
