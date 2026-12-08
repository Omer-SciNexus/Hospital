import { DEMO_MODE } from "@/config/demo";
import { activeDoctor, canManageDoctor } from "@/server/booking/doctors";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";

/**
 * A doctor's profile photo. Anyone may see the photo of a published profile. Before
 * publishing, only the doctor and admins can see it (for the preview).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (DEMO_MODE) return new Response("Not found", { status: 404 });
  const { slug } = await params;
  const profile = await getDb().doctorProfile.findUnique({
    where: { slug },
    select: { userId: true, published: true, user: { select: { roles: true, disabledAt: true, doctorPhoto: { select: { data: true } } } } },
  });
  const photo = profile?.user.doctorPhoto?.data;
  if (!profile || !photo) return new Response("Not found", { status: 404 });

  const isPublic = profile.published && !profile.user.disabledAt && profile.user.roles.includes(activeDoctor.roles.has);
  if (!isPublic) {
    const session = await getSession();
    if (!session || !canManageDoctor(session.user, profile.userId)) return new Response("Not found", { status: 404 });
  }
  return new Response(Buffer.from(photo), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      // A new photo gets a new address (?v=). One hour, so a hidden profile's photo goes away soon.
      "Cache-Control": isPublic ? "public, max-age=3600" : "private, no-store",
    },
  });
}
