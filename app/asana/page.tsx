import type { Metadata } from "next";
import { Asana } from "@/components/asana";

export const metadata: Metadata = { title: "Asana, Control desk" };

export default function Page() {
  return <Asana />;
}
