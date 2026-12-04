import { requireAuth } from "../_shared/auth.ts";
import {
  handleCors,
  errorResponse,
} from "../_shared/response.ts";
import { unauthorized } from "../_shared/errors.ts";
import { routeRequest } from "./router.ts";

Deno.serve(async (req: Request) => {
  try {
    const corsResponse = handleCors(req);

    if (corsResponse) {
      return corsResponse;
    }

    let user;

    try {
      user = await requireAuth(req);
    } catch {
      throw unauthorized();
    }

    return await routeRequest({
      req,
      user,
    });
  } catch (error) {
    return errorResponse(error);
  }
});