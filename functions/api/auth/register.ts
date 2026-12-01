import { json, optionsResponse, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(_ctx: PagesContext): Promise<Response> {
  return json(
    {
      error: "New accounts are created on fieldtoforestfarm.com.au/signup so we can verify your email and set up your property.",
      signupUrl: "/signup?next=/permaculture/app",
    },
    403,
  );
}
