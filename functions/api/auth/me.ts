import { getAuthUser, json, optionsResponse, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  return json({ user });
}
