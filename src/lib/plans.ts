export type PlanId = "free" | "plus" | "studio";
export type PaidPlan = Exclude<PlanId, "free">;

export type Plan = {
  id: PlanId;
  name: string;
  who: string;
  /** In euros. A year is paid as ten months. */
  monthly: number;
  includes: { what: string; /** Not built yet, and said so wherever it's listed. */ soon?: boolean }[];
};

/**
 * Nothing charges anybody yet: pressing Get it is all there is to it. Which plan
 * somebody has is kept with their other preferences, in this browser. That's
 * easy to fake, and has to move to the account before it costs money.
 */
export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    who: "Make a site and put it online.",
    monthly: 0,
    includes: [
      { what: "As many sites as you like" },
      { what: "Every block and template" },
      { what: "A short address for each site" },
      { what: "Contact form and messages" },
      { what: "Download your site as a file" },
    ],
  },
  {
    id: "plus",
    name: "Plus",
    who: "For a site that has your own name on it.",
    monthly: 6,
    includes: [
      { what: "Everything in Free" },
      { what: "Your own logo on every page" },
      { what: "See how many people visit, and where they come from" },
      { what: "A password on a site that isn't for everyone" },
      { what: "Older versions of your site, kept for 30 days" },
      { what: "Get back a site you deleted, for 30 days" },
      { what: "Your own web address", soon: true },
      { what: "An email when somebody writes to you", soon: true },
    ],
  },
  {
    id: "studio",
    name: "Studio",
    who: "For people who make sites for other people.",
    monthly: 15,
    includes: [
      { what: "Everything in Plus" },
      { what: "Work on a site together, up to five people", soon: true },
      { what: "Ten web addresses", soon: true },
      { what: "Hand a finished site over to a client", soon: true },
      { what: "Answers from a person within a day", soon: true },
    ],
  },
];

export const planCalled = (id: PlanId) => PLANS.find((plan) => plan.id === id)!;

export const euros = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
