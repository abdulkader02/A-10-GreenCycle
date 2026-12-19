import type { LucideIcon } from "lucide-react";
import { Leaf, Recycle, ShieldCheck, Truck, Wallet } from "lucide-react";

export type HowItWorksStep = {
  title: string;
  description: string;
  icon: LucideIcon;
};

export const HOW_IT_WORKS: HowItWorksStep[] = [
  { title: "Submit request", description: "Choose waste categories, add pickup details, and submit your collection request.", icon: Leaf },
  { title: "Admin approves", description: "An admin reviews the request and approves it for collection.", icon: ShieldCheck },
  { title: "Operator collects", description: "An assigned operator visits and collects the waste at the scheduled time.", icon: Truck },
  { title: "Customer pays", description: "After collection is confirmed, you review the final fee and complete payment.", icon: Wallet },
  { title: "Sorted & recycled", description: "Collected items are sorted so recyclable materials can be processed responsibly.", icon: Recycle },
];

export type AwarenessFact = {
  fact: string;
  sourceName: string;
  sourceUrl: string;
};

export const AWARENESS_FACTS: AwarenessFact[] = [
  {
    fact: "Recycling helps reduce the amount of waste sent to landfills and incinerators.",
    sourceName: "U.S. EPA, Recycling Basics and Benefits",
    sourceUrl: "https://www.epa.gov/recycle/recycling-basics-and-benefits",
  },
  {
    fact: "Recycling conserves natural resources such as timber, water, and minerals by reducing the need for new raw materials.",
    sourceName: "U.S. EPA, Recycling Basics and Benefits",
    sourceUrl: "https://www.epa.gov/recycle/recycling-basics-and-benefits",
  },
];
