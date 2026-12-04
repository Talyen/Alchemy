import { capitalizeWord } from "@/lib/utils";

export function titleFromSlug(id: string): string {
  return id.split("-").map(capitalizeWord).join(" ");
}
