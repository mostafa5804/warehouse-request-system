import { Prisma } from "@prisma/client";
import crypto from "crypto";
import { getCurrentJalaliYear } from "./jalali";

export type DocType =
  | "REQ"
  | "PUR"
  | "DEL"
  | "GRN"
  | "RET"
  | "FUEL"
  | "EXIT"
  | "ADV"
  | "NIF"
  | "DWG";

export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  docType: DocType
): Promise<string> {
  const jalaliYear = getCurrentJalaliYear();
  const seq = await tx.documentSequence.upsert({
    where: {
      docType_jalaliYear: {
        docType,
        jalaliYear,
      },
    },
    update: {
      lastNumber: { increment: 1 },
    },
    create: {
      docType,
      jalaliYear,
      lastNumber: 1,
    },
  });

  const padded = String(seq.lastNumber).padStart(4, "0");
  return `${docType}-${jalaliYear}-${padded}`;
}

export function generateVerificationCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}
