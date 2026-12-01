export const designConcepts = [
  {
    id: "garden",
    name: "Fieldform Gardens",
    trade: "Landscape design",
    domain: "fieldform.example",
    image: "/design/garden.webp",
    alt: "Olive tree, stone steps and native planting beside a limestone house",
    headline: ["Gardens for", "slower living."],
    introduction:
      "Residential landscapes shaped by stone, shade and native planting.",
    action: "Plan your garden",
    originalTitle: "Welcome to Fieldform Gardens",
    originalText:
      "We offer landscape design, planting plans and garden maintenance. Browse our services to learn more about what we do.",
    links: ["Landscape design", "Planting plans", "Garden care"],
    notes: [
      [
        "Lead with the work",
        "A full-width garden photograph gives a homeowner a sense of the proposed planting style before they read the services.",
      ],
      [
        "Make the next step specific",
        "“Plan your garden” turns a general contact link into an invitation to discuss a project.",
      ],
      [
        "Keep the first screen focused",
        "The new hierarchy gives the headline, project image and inquiry one clear place each.",
      ],
    ],
  },
  {
    id: "joinery",
    name: "Bench & Beam",
    trade: "Custom joinery",
    domain: "benchandbeam.example",
    image: "/design/joinery.webp",
    alt: "Handcrafted oak stool on a woodworking bench with shavings and a hand plane",
    headline: ["Made to fit.", "Built in oak."],
    introduction:
      "Bespoke furniture and fitted joinery, from an initial sketch to the final finish.",
    action: "Discuss a commission",
    originalTitle: "Bench & Beam Woodworking",
    originalText:
      "Our workshop makes furniture and cabinetry. For further details about our products and services, please get in touch.",
    links: ["Custom furniture", "Fitted cabinetry", "Workshop enquiries"],
    notes: [
      [
        "Show the material",
        "A close detail of oak and a finished piece introduces the craft without asking visitors to open a gallery.",
      ],
      [
        "Name the service",
        "The opening description explains the distinction between bespoke furniture and fitted joinery.",
      ],
      [
        "Invite a project brief",
        "“Discuss a commission” gives a visitor who needs custom work a more useful starting point.",
      ],
    ],
  },
] as const;
export type DesignConcept = (typeof designConcepts)[number];
