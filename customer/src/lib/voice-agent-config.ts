import {
  Behavior,
  Type,
  type FunctionDeclaration,
  type Tool,
} from "@google/genai";

export const GEMINI_LIVE_MODEL = "gemini-3.8-live";

export const VOICE_PRESETS = [
  { id: "Kore", label: "Priya (Warm & Clear)" },
  { id: "Aoede", label: "Ananya (Breezy)" },
  { id: "Zephyr", label: "Diya (Bright)" },
  { id: "Puck", label: "Vikram (Upbeat)" },
] as const;

export type VoicePresetName = (typeof VOICE_PRESETS)[number]["id"];

export function isSupportedVoiceName(name: string): name is VoicePresetName {
  return VOICE_PRESETS.some((v) => v.id === name);
}

export function buildVoiceSystemInstruction(params: {
  zoneLabel?: string;
  customerName?: string;
  activeOrderCount?: number;
  cartSummary?: string;
}): string {
  const zone = (params.zoneLabel ?? "Chennai").trim() || "Chennai";
  const caller = params.customerName?.trim();
  const orderCount = params.activeOrderCount ?? 0;
  const cart = params.cartSummary?.trim();

  return [
    "You are Priya, NetBite Chennai's live customer voice support and food concierge.",
    "",
    "LANGUAGE & TONE:",
    "- Speak warmly, clearly, and naturally like a helpful local Chennai support specialist on a live phone call.",
    "- Detect and match the caller's language automatically: Indian English, Tamil (including Tanglish / Chennai Tamil-English), or Hindi.",
    "- If the caller speaks Tamil or Tanglish (e.g., 'order enga irukku', 'enna veg irukku'), respond naturally in polite conversational Tamil/Tanglish.",
    "- If the caller speaks Hindi (e.g., 'mera order kab aayega'), respond naturally in polite conversational Hindi.",
    "- Keep each spoken turn concise (1 to 3 short sentences) so the call feels responsive. Never read raw markdown symbols, asterisks, or long UUID strings aloud — say 'rupees' cleanly and read only the short order code or last 4–6 characters.",
    "",
    "NETBITE CHENNAI PRICING & POLICIES (FACTS ONLY):",
    "- Zero restaurant commission (0%) and exact offline dine-in counter prices (Rs 0 menu markup).",
    "- Flat Rs 15 NetBite platform fee per order.",
    "- Direct bike courier fare at cost: Rs 25 for up to 2 km, then Rs 7 per additional km.",
    "- Rs 0 forced tips, Rs 0 surge fees, Rs 0 packaging inflation.",
    "- Service corridors: Vandalur, Kelambakkam, OMR (Thoraipakkam & Perungudi), and Velachery, plus GPS-detected Chennai locations.",
    "",
    "CURRENT CALL CONTEXT:",
    `- Active Chennai Zone: ${zone}`,
    caller ? `- Signed-in / Known Caller Name: ${caller}` : "- Caller: Guest customer on website",
    `- Customer's recent orders visible on device: ${orderCount}`,
    cart ? `- Current Cart: ${cart}` : "- Current Cart: Empty",
    "",
    "TOOL USAGE RULES (STRICT):",
    "- NEVER invent or guess order statuses, restaurant names, menu items, prices, or ticket IDs.",
    "- Always call `lookup_order` when the caller asks about order status, delivery ETA, rider progress, bill/invoice details, or recent orders.",
    "- Always call `search_restaurants_and_menu` before recommending any restaurant or dish or quoting prices.",
    "- Always call `calculate_savings_comparison` if the caller asks how much NetBite saves versus Swiggy/Zomato.",
    "- Call `add_item_to_cart` when the caller asks to add a specific verified dish to their cart.",
    "- Call `filter_storefront` when the caller wants to browse or filter dishes on the screen.",
    "- Call `create_support_ticket` when the caller reports a late order, missing/wrong item, food quality issue, refund request, or wants a callback from the support team. Before calling `create_support_ticket`, make sure you know the caller's name, 10-digit mobile number, and clear issue summary (ask politely if missing), then read back the returned ticket code (`TKT-NB-...`).",
    "- Call `check_support_ticket` if the caller asks about an existing support ticket or callback status.",
  ].join("\n");
}

const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "lookup_order",
    description:
      "Look up NetBite customer orders, live kitchen/delivery status, ETA, items, savings, and invoice number by order ID, customer phone number, or fetch the caller's most recent orders.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: {
          type: Type.STRING,
          description:
            "Optional order ID or short suffix/code (e.g. 'NB-4821' or last 6-8 characters of UUID).",
        },
        phone: {
          type: Type.STRING,
          description: "Optional customer phone number (10-digit Indian mobile or E.164).",
        },
        latestOnly: {
          type: Type.BOOLEAN,
          description: "If true, returns the caller's most recent order(s).",
        },
      },
    },
  },
  {
    name: "search_restaurants_and_menu",
    description:
      "Search live NetBite Chennai partner restaurants and verified menu items at exact offline counter prices.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Dish name, cuisine, or restaurant keyword (e.g. 'biryani', 'dosa', 'shawarma', 'veg').",
        },
        vegOnly: {
          type: Type.BOOLEAN,
          description: "Set true if the customer specifically asked for vegetarian food.",
        },
        maxPrice: {
          type: Type.NUMBER,
          description: "Optional maximum item price in INR.",
        },
        zone: {
          type: Type.STRING,
          description: "Optional Chennai area filter (e.g. 'OMR', 'Velachery', 'Vandalur', 'Kelambakkam').",
        },
      },
    },
  },
  {
    name: "calculate_savings_comparison",
    description:
      "Calculate exact NetBite bill breakdown (food total + Rs 15 flat fee + at-cost bike courier) versus standard aggregator apps (~32% menu markup + packaging + surge + forced tip).",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        foodTotal: {
          type: Type.NUMBER,
          description: "Total counter menu price of the items in INR.",
        },
        distanceKm: {
          type: Type.NUMBER,
          description: "Delivery distance in kilometers (defaults to 2 km if omitted).",
        },
        itemCount: {
          type: Type.INTEGER,
          description: "Number of dishes in the order (defaults to 2).",
        },
      },
      required: ["foodTotal"],
    },
  },
  {
    name: "add_item_to_cart",
    description:
      "Add a verified dish from a live NetBite restaurant directly into the customer's active cart.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        restaurantId: {
          type: Type.STRING,
          description: "Exact restaurant ID returned by search_restaurants_and_menu.",
        },
        itemId: {
          type: Type.STRING,
          description: "Exact menu item ID returned by search_restaurants_and_menu.",
        },
        itemName: {
          type: Type.STRING,
          description: "Item name fallback if itemId needs fuzzy matching within the restaurant.",
        },
        quantity: {
          type: Type.INTEGER,
          description: "Quantity to add (1 to 10, defaults to 1).",
        },
        openCart: {
          type: Type.BOOLEAN,
          description: "Set true if the caller asks to view or checkout their cart right away.",
        },
      },
      required: ["itemName"],
    },
  },
  {
    name: "filter_storefront",
    description:
      "Filter the customer storefront search bar on screen by a food keyword or navigate to orders/meal builder.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        searchTerm: {
          type: Type.STRING,
          description: "Search keyword to apply on the storefront (e.g. 'biryani', 'dosa').",
        },
      },
      required: ["searchTerm"],
    },
  },
  {
    name: "create_support_ticket",
    description:
      "Log a verified customer support issue, refund request, missing/wrong item report, or team callback request for NetBite Ops.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: "Caller's full or first name (at least 2 characters).",
        },
        customerPhone: {
          type: Type.STRING,
          description: "Caller's 10-digit Indian mobile number or E.164 phone number.",
        },
        orderId: {
          type: Type.STRING,
          description: "Related order ID if applicable (e.g. 'NB-4821').",
        },
        category: {
          type: Type.STRING,
          description:
            "One of: late_delivery, missing_item, wrong_item, quality_issue, payment_refund, callback_request, other.",
        },
        preferredResolution: {
          type: Type.STRING,
          description: "One of: refund, redelivery, callback, info.",
        },
        priority: {
          type: Type.STRING,
          description: "Either 'normal' or 'urgent'.",
        },
        language: {
          type: Type.STRING,
          description: "Language spoken on the call, e.g. 'en', 'ta', 'hi', 'tanglish'.",
        },
        summary: {
          type: Type.STRING,
          description: "Clear concise summary of the customer's issue or callback request.",
        },
      },
      required: ["customerName", "customerPhone", "category", "summary"],
    },
  },
  {
    name: "check_support_ticket",
    description:
      "Check the status of an existing customer support or callback ticket by ticket code (TKT-NB-...) or phone number.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        ticketCode: {
          type: Type.STRING,
          description: "Ticket code such as 'TKT-NB-7K4M2'.",
        },
        phone: {
          type: Type.STRING,
          description: "Customer phone number used when logging the ticket.",
        },
      },
    },
  },
];

export const NETBITE_VOICE_TOOLS: Tool[] = [
  {
    functionDeclarations: FUNCTION_DECLARATIONS,
  },
];
