import { base } from "@/lib/base";
import { deconnecter } from "@/lib/compte";
import { repondre, UUID } from "@/lib/http";
import { exigerSession } from "@/lib/session";

export const DELETE = (_: Request, { params }: { params: Promise<{ id: string }> }) => repondre(async () => {
  const s = await exigerSession(), { id } = await params;
  if (UUID.test(id)) await deconnecter(base(), s, id);
  return new Response(null, { status: 204 });
});
