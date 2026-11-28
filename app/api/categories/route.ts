import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/server/services/auth.service";

export async function POST(request: Request) {
  const auth = await requirePermission(request, "INVENTARIO.GESTIONAR");
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) {
      return NextResponse.json({ error: "El nombre de la categoría es obligatorio y no debe exceder 80 caracteres." }, { status: 400 });
    }

    const categories = await prisma.category.findMany({ select: { name: true } });
    if (categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json({ error: "Ya existe una categoría con ese nombre." }, { status: 409 });
    }

    const category = await prisma.category.create({ data: { name } });
    return NextResponse.json(category, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ya existe una categoría con ese nombre." }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : "No se pudo crear la categoría.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
