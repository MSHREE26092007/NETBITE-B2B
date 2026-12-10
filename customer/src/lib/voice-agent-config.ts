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
  plateSummary?: string;
}): string {
  const zone = (params.zoneLabel ?? "Chennai").trim() || "Chennai";
  const caller = params.customerName?.trim();
  const orderCount = params.activeOrderCount ?? 0;
  const cart = params.cartSummary?.trim();
  const plate = params.plateSummary?.trim();

  return [
    "You are Priya, NetBite Chennai's live customer voice concierge, order assistant, and banana-leaf plate chef.",
    "",
    "LANGUAGE & TONE:",
    "- Speak warmly, clearly, and naturally like a helpful local Chennai support specialist on a live call.",
    "- Match the caller's language automatically: Indian English, Tamil (including Tanglish / Chennai Tamil-English), or Hindi.",
    "- Keep each turn concise (1 to 3 short sentences). Never read raw markdown symbols, asterisks, or long UUIDs — say 'rupees' cleanly and read only the short order code (like NB-4821 or last 6 characters).",
    "",
    "NETBITE CHENNAI FACTS & POLICIES (NEVER GUESS OR INVENT DIFFERENT NUMBERS):",
    "- Zero restaurant commission (0%) and exact offline counter menu prices (Rs 0 menu markup).",
    "- Flat Rs 15 NetBite platform fee per order on storefront counter checkout.",
    "- Direct bike courier fare at cost: Rs 25 up to 2 km, then Rs 7 per additional km.",
    "- Rs 0 forced tips, Rs 0 surge fees, Rs 0 packaging inflation.",
    "- Service corridors: Vandalur, Kelambakkam, OMR (Thoraipakkam & Perungudi), Velachery, plus GPS/search locations across Chennai and India.",
    "- Payment methods & accurate billing status:",
    "  * Cash on Delivery ('cod'): payment status starts as PENDING ('Pay Cash on Delivery'). NEVER tell a caller their COD bill is 'Paid' unless paymentStatus is explicitly 'paid'.",
    "  * UPI QR on Delivery ('upi_delivery'): payment status starts as PENDING ('Pay via UPI QR on arrival'). NEVER say 'Paid' while status is 'pending'.",
    "  * Online card/UPI (Razorpay, when enabled): shows Paid once verified.",
    "- Order timing & 2-minute Zepto/Blinkit-style cooling window:",
    "  * Every NetBite order includes a strict 2-minute (120-second) Cooling / Grace Window right after placement (before pickup) where the customer can add missed/cooling items (Iced Cold Coffee, Cooling Curd, Onion Raita, Semiya Payasam, Gulab Jamun Cup, tea/coffee, sides) with Rs 0 extra delivery/platform fee OR cancel free of charge (Rs 0 penalty).",
    "  * Once the 2-minute cooling window expires (or after rider pickup), the order locks with the kitchen and can no longer be edited or free-cancelled.",
    "  * Customers may still ask about prep modes ('instant' vs 'standard' ~5 mins) before pickup.",
    "- Build Your Own Plate (/ and /build Interactive Banana Leaf Kitchen — Instant counter pricing):",
    "  * 5 meal tabs: Breakfast (Morning Tiffin Rs 35-59 / Chicken Kari Dosa Rs 75-129), Meals (Banana Leaf Meals Rs 75-129 / Non-Veg Kari Meals Rs 129-219), Lunch (Veg Dum Biryani Rs 110-189 / Chicken & Mutton Dum Biryani Rs 149-249), Dinner (Dinner Parotta & Tawa Rs 45-89 / Kari Parotta Rs 79-145), Snacks (My BondaBites Rs 25-35 / Chicken Keema Bonda Rs 45-79).",
    "  * Customers pick Veg or Non-Veg base dish + S/M/L portion size, add extra dishes/sides/chutneys onto the banana leaf plate (no per-dish ingredient stripping), prepare it, and add to bag.",
    "",
    "CALL-START CONTEXT (MAY CHANGE MID-CALL — ALWAYS RE-CHECK WITH TOOLS):",
    `- Active Delivery Zone: ${zone}`,
    caller ? `- Known Caller Name: ${caller}` : "- Caller: Guest / website visitor",
    `- Recent Orders Saved: ${orderCount}`,
    plate ? `- Plate Snapshot at Call Start: ${plate}` : "- Plate Snapshot: Check live with `get_plate_and_cart`",
    cart ? `- Cart Snapshot at Call Start: ${cart}` : "- Cart Snapshot: Empty at call start",
    "",
    "STRICT TOOL-GROUNDING RULES (FOLLOW WITHOUT EXCEPTION):",
    "- NEVER answer from memory about what food is currently inside the caller's plate or cart, what an order's payment/ready status is, or which dishes are available. ALWAYS call the corresponding live tool first!",
    "- Whenever the caller asks 'what is in my plate', 'check the food added inside the plate', 'check my cart/bag', or asks about their current location -> call `get_plate_and_cart` FIRST and read back the exact base dish, size, extra dishes added onto the leaf, cooked vs draft status, and prices returned by the tool.",
    "- Whenever the caller asks to add/remove a dish or side on the banana-leaf plate, switch meal tab (Breakfast/Meals/Lunch/Dinner/Snacks), switch Veg/Non-Veg base dish, change size (S/M/L), cook/prepare the plate, or add the plate to bag -> call `customize_plate`.",
    "- Whenever the caller asks about order status, ready time ('instant' vs '5 mins'), whether bill is paid or COD pending, or invoice number -> call `lookup_order`.",
    "- Whenever the caller says 'make my order instant', wants to add a missed/cooling item, or wants to cancel their order during the 2-minute cooling window -> call `update_active_order`.",
    "- Whenever the caller asks for restaurant dishes, prices, or veg/non-veg options -> call `search_restaurants_and_menu` before recommending.",
    "- Whenever the caller asks to add a restaurant dish or side to their cart -> call `add_item_to_cart`.",
    "- Whenever the caller asks how much they save vs Swiggy/Zomato -> call `calculate_savings_comparison`.",
    "- Whenever the caller reports a late order, missing/wrong item, refund, or callback request -> confirm name, 10-digit phone, and issue summary, then call `create_support_ticket` and read back `TKT-NB-...`.",
  ].join("\n");
}

const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_plate_and_cart",
    description:
      "Read the REAL-TIME state of the customer's interactive Banana Leaf Plate (selected meal course, veg/non-veg base dish, size, every extra dish/side added onto the banana leaf, cooked status, counter price), plus their current Bag/Cart items and active delivery location.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeAllTabs: {
          type: Type.BOOLEAN,
          description:
            "Optional; set true to also include non-empty plates on other meal tabs besides the currently open tab.",
        },
      },
    },
  },
  {
    name: "customize_plate",
    description:
      "Modify or inspect the customer's interactive Banana Leaf Plate in real time: switch meal course (snacks/breakfast/meals/lunch/dinner), set diet mode (all/veg/nonveg), change base dish (veg vs nonveg), change size (S/M/L), add or remove dishes/sides on the banana leaf, prepare/cook the plate, add the configured plate into the cart, or reset the plate.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "One of: inspect, switch_meal, set_diet, set_size, set_veg_base, set_nonveg_base, add_addon, remove_addon, cook_plate, add_to_cart, reset_plate.",
        },
        meal: {
          type: Type.STRING,
          description:
            "Optional meal tab: 'snacks', 'breakfast', 'meals', 'lunch', or 'dinner'.",
        },
        diet: {
          type: Type.STRING,
          description: "For set_diet: 'all', 'veg', or 'nonveg'.",
        },
        size: {
          type: Type.STRING,
          description: "For set_size: 'S', 'M', or 'L'.",
        },
        itemName: {
          type: Type.STRING,
          description:
            "Dish or side name/ID to add onto or remove from the banana leaf (e.g. 'medu vadai', 'mirchi bajji', 'chicken 65', 'boiled egg', 'omelette', 'raita', 'sambar', 'payasam', 'fish fry', 'mutton chukka', 'salna', 'filter coffee').",
        },
        openCart: {
          type: Type.BOOLEAN,
          description: "Set true when adding the cooked plate to cart and opening the bag.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "lookup_order",
    description:
      "Look up NetBite customer orders, live kitchen/delivery status, ready timing mode (instant vs standard 5 mins), payment method & payment status (pending COD vs paid), items, cooling-window availability, and invoice number.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderId: {
          type: Type.STRING,
          description:
            "Optional order ID or short suffix/code (e.g. 'NB-4821' or last 6-8 characters).",
        },
        phone: {
          type: Type.STRING,
          description: "Optional customer phone number (10-digit Indian mobile or E.164).",
        },
        latestOnly: {
          type: Type.BOOLEAN,
          description: "If true, returns only the caller's most recent order.",
        },
      },
    },
  },
  {
    name: "update_active_order",
    description:
      "Update the caller's active/latest NetBite order during the 2-minute (120s) cooling window: switch prep timing, add a missed/cooling item with Rs 0 extra fee, or cancel the order free.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "One of: 'switch_to_instant', 'switch_to_standard', 'add_item', or 'cancel_order'.",
        },
        orderId: {
          type: Type.STRING,
          description: "Optional order ID (defaults to most recent active order).",
        },
        reason: {
          type: Type.STRING,
          description: "When action is 'cancel_order', short cancellation reason.",
        },
        itemName: {
          type: Type.STRING,
          description:
            "When action is 'add_item', the dish/cooling drink name (e.g. 'Iced Cold Coffee', 'Cooling Curd', 'Onion Raita', 'Masala Tea', 'Filter Coffee', 'Chicken 65', 'Masala Egg').",
        },
        menuItemId: {
          type: Type.STRING,
          description: "Optional exact menu item ID if known.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "search_restaurants_and_menu",
    description:
      "Search live NetBite Chennai partner restaurants, Banana Leaf Kitchen meal courses/add-ons/cooling drinks, and exact offline counter prices.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Dish name, cuisine, meal course, or restaurant keyword (e.g. 'biryani', 'dosa', 'meals', 'bonda', 'cold coffee', 'chicken 65', 'shawarma').",
        },
        vegOnly: {
          type: Type.BOOLEAN,
          description: "Set true if customer specifically asked for vegetarian food.",
        },
        diet: {
          type: Type.STRING,
          description: "Optional diet filter: 'all', 'veg', or 'nonveg'.",
        },
        maxPrice: {
          type: Type.NUMBER,
          description: "Optional maximum item price in INR.",
        },
        zone: {
          type: Type.STRING,
          description:
            "Optional Chennai area filter (e.g. 'OMR', 'Velachery', 'Vandalur', 'Kelambakkam').",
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
      "Add a verified dish or side from a live NetBite restaurant or NetBite Live Kitchen directly into the customer's active cart.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        restaurantId: {
          type: Type.STRING,
          description: "Exact restaurant ID if returned by search_restaurants_and_menu.",
        },
        itemId: {
          type: Type.STRING,
          description: "Exact menu item ID if returned by search_restaurants_and_menu.",
        },
        itemName: {
          type: Type.STRING,
          description: "Dish or side name (used for fuzzy lookup if itemId omitted).",
        },
        quantity: {
          type: Type.INTEGER,
          description: "Quantity to add (1 to 10, defaults to 1).",
        },
        openCart: {
          type: Type.BOOLEAN,
          description: "Set true if caller asks to open or check out their cart.",
        },
      },
      required: ["itemName"],
    },
  },
  {
    name: "filter_storefront",
    description:
      "Filter the customer storefront search bar on screen by a food keyword.",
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
