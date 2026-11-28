import { getAuthUser, json, optionsResponse, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  return json({ token: user.token, user: { id: user.id, email: user.email, name: user.name } });
}
