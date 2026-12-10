import type {
  NetBiteMenuItem,
  NetBiteOrder,
  NetBiteRestaurant,
} from "@/lib/netbite-data";

export type SnackSizeId = "S" | "M" | "L";
export type MealCategoryId =
  | "snacks"
  | "breakfast"
  | "meals"
  | "lunch"
  | "dinner";
export type DietPreference = "all" | "nonveg" | "veg";

export interface SnackSizeOption {
  id: SnackSizeId;
  label: string;
  basePrice: number;
  otherAppPrice: number;
  portionNote?: string;
}

export interface SnackIngredientOption {
  id: string;
  name: string;
  price: number;
  img: string;
  particleColor: string;
  isVeg: boolean;
}

export type PlatePlacement = "left" | "right" | "bowl";

export interface SnackPlateAddonOption {
  id: string;
  name: string;
  fullName: string;
  price: number;
  otherAppPrice: number;
  img: string;
  plateImg: string;
  placement: PlatePlacement;
  isVeg: boolean;
}

export interface SnackSideOption {
  id: string;
  name: string;
  price: number;
  otherAppPrice: number;
  img: string;
  description: string;
  isVeg: boolean;
}

export interface NonVegMainVariant {
  dishLabel: string;
  sizes: Record<SnackSizeId, SnackSizeOption>;
  rawImg: string;
  rawAlt: string;
  cookedImg: string;
  cookedAlt: string;
  rawStatusLabel: string;
  cookingStatusLabel: string;
  cookedStatusLabel: string;
  cookButtonLabel: string;
  cookingButtonLabel: string;
}

export interface MealCourseConfig {
  id: MealCategoryId;
  tabLabel: string;
  timeBadge: string;
  titlePrefix: string;
  titleAccent: string;
  subtitle: string;
  dishLabel: string;
  sizes: Record<SnackSizeId, SnackSizeOption>;
  rawImg: string;
  rawAlt: string;
  cookedImg: string;
  cookedAlt: string;
  rawStatusLabel: string;
  cookingStatusLabel: string;
  cookedStatusLabel: string;
  cookButtonLabel: string;
  cookingButtonLabel: string;
  nonVegVariant: NonVegMainVariant;
  emptyHint: string;
  cookedHint: string;
  ingredientsHeading: string;
  addonsHeading: string;
  addonsSubtitle: string;
  ingredients: SnackIngredientOption[];
  addons: SnackPlateAddonOption[];
  sides: SnackSideOption[];
  kitchenSteps: [string, string, string, string];
}

export const SNACK_SIZES: Record<SnackSizeId, SnackSizeOption> = {
  S: { id: "S", label: "Small", basePrice: 25, otherAppPrice: 38 },
  M: { id: "M", label: "Medium", basePrice: 29, otherAppPrice: 44 },
  L: { id: "L", label: "Large", basePrice: 35, otherAppPrice: 52 },
};

export const SNACK_INGREDIENTS: SnackIngredientOption[] = [
  {
    id: "maida",
    name: "Maida",
    price: 10,
    img: "/bondabites/ing-maida.png",
    particleColor: "#F6EFE2",
    isVeg: true,
  },
  {
    id: "onion",
    name: "Onion",
    price: 6,
    img: "/bondabites/ing-onion.png",
    particleColor: "#E477A8",
    isVeg: true,
  },
  {
    id: "chilli",
    name: "Green chilli",
    price: 4,
    img: "/bondabites/ing-chilli.png",
    particleColor: "#63C738",
    isVeg: true,
  },
  {
    id: "cumin",
    name: "Cumin seeds",
    price: 3,
    img: "/bondabites/ing-cumin.png",
    particleColor: "#9D6632",
    isVeg: true,
  },
  {
    id: "sn-keema",
    name: "Chicken Keema",
    price: 28,
    img: "/meals/ing-keema.png",
    particleColor: "#A63A1E",
    isVeg: false,
  },
];

export const SNACK_ADDONS: SnackPlateAddonOption[] = [
  {
    id: "vadai",
    name: "Medu Vadai",
    fullName: "Medu Vadai (Plate Add-on)",
    price: 20,
    otherAppPrice: 32,
    img: "/bondabites/addon-vadai.png",
    plateImg: "/bondabites/plate-vadai.png",
    placement: "left",
    isVeg: true,
  },
  {
    id: "bajji",
    name: "Bajji",
    fullName: "Mirchi Bajji (Plate Add-on)",
    price: 15,
    otherAppPrice: 25,
    img: "/bondabites/addon-bajji.png",
    plateImg: "/bondabites/plate-bajji.png",
    placement: "right",
    isVeg: true,
  },
  {
    id: "sn-chicken65",
    name: "Chicken 65",
    fullName: "Crispy Chicken 65",
    price: 55,
    otherAppPrice: 85,
    img: "/meals/lunch-chicken65.png",
    plateImg: "/meals/lunch-chicken65.png",
    placement: "left",
    isVeg: false,
  },
  {
    id: "coconut",
    name: "Coconut",
    fullName: "Coconut Chutney",
    price: 0,
    otherAppPrice: 10,
    img: "/bondabites/addon-chutney-coconut.png",
    plateImg: "/bondabites/plate-chutney-coconut.png",
    placement: "bowl",
    isVeg: true,
  },
  {
    id: "mint",
    name: "Mint",
    fullName: "Mint Chutney",
    price: 5,
    otherAppPrice: 15,
    img: "/bondabites/addon-chutney-mint.png",
    plateImg: "/bondabites/plate-chutney-mint.png",
    placement: "bowl",
    isVeg: true,
  },
  {
    id: "tomato",
    name: "Tomato",
    fullName: "Tomato Chutney",
    price: 5,
    otherAppPrice: 15,
    img: "/bondabites/addon-chutney-tomato.png",
    plateImg: "/bondabites/plate-chutney-tomato.png",
    placement: "bowl",
    isVeg: true,
  },
];

export const SNACK_SIDES: SnackSideOption[] = [
  {
    id: "side-murukku",
    name: "Murukku",
    price: 15,
    otherAppPrice: 25,
    img: "/bondabites/side-murukku.png",
    description: "Crispy golden spirals from the kadai",
    isVeg: true,
  },
  {
    id: "side-sn-chicken-bonda",
    name: "Chicken Bonda",
    price: 35,
    otherAppPrice: 54,
    img: "/meals/nv-chicken-bonda.png",
    description: "Stuffed spicy chicken & egg bonda",
    isVeg: false,
  },
  {
    id: "side-ln-c65",
    name: "Chicken 65",
    price: 55,
    otherAppPrice: 85,
    img: "/meals/lunch-chicken65.png",
    description: "Crispy curry-leaf tossed Chicken 65",
    isVeg: false,
  },
  {
    id: "side-sweet-poli",
    name: "Sweet poli",
    price: 25,
    otherAppPrice: 38,
    img: "/bondabites/side-sweet-poli.png",
    description: "Warm jaggery-stuffed festive poli",
    isVeg: true,
  },
  {
    id: "side-tea",
    name: "Masala Tea",
    price: 12,
    otherAppPrice: 22,
    img: "/bondabites/side-tea.png",
    description: "Steaming kulhad masala chai",
    isVeg: true,
  },
  {
    id: "side-coffee",
    name: "Filter Coffee",
    price: 15,
    otherAppPrice: 28,
    img: "/bondabites/side-coffee.png",
    description: "Frothed brass dabarah degree kaapi",
    isVeg: true,
  },
  {
    id: "side-extra-bonda",
    name: "Extra Bonda",
    price: 20,
    otherAppPrice: 32,
    img: "/bondabites/side-bonda.png",
    description: "Single crisp golden bonda on leaf",
    isVeg: true,
  },
];

export const MEAL_COURSES: Record<MealCategoryId, MealCourseConfig> = {
  snacks: {
    id: "snacks",
    tabLabel: "Snacks",
    timeBadge: "Evening Kadai · Veg & Non-Veg",
    titlePrefix: "Build Your Own",
    titleAccent: "BondaBites",
    subtitle:
      "Pick your size, pour batter or spicy chicken keema, fry live, and pay exact counter rates.",
    dishLabel: "My BondaBites",
    sizes: SNACK_SIZES,
    rawImg: "/bondabites/raw-bonda.png",
    rawAlt: "Raw bonda dough",
    cookedImg: "/bondabites/fried-bonda.png",
    cookedAlt: "Crispy golden fried bonda",
    rawStatusLabel: "Raw Dough",
    cookingStatusLabel: "Frying Live",
    cookedStatusLabel: "Crispy Golden",
    cookButtonLabel: "Fry Bonda",
    cookingButtonLabel: "Frying in Hot Kadai...",
    nonVegVariant: {
      dishLabel: "Chicken Keema Bonda",
      sizes: {
        S: { id: "S", label: "Small", basePrice: 45, otherAppPrice: 68 },
        M: { id: "M", label: "Medium", basePrice: 59, otherAppPrice: 88 },
        L: { id: "L", label: "Large", basePrice: 79, otherAppPrice: 118 },
      },
      rawImg: "/bondabites/raw-bonda.png",
      rawAlt: "Spiced chicken keema bonda batter",
      cookedImg: "/meals/nv-chicken-bonda.png",
      cookedAlt: "Crispy golden stuffed chicken & egg bonda",
      rawStatusLabel: "Keema Batter",
      cookingStatusLabel: "Frying Live",
      cookedStatusLabel: "Stuffed Chicken Bonda",
      cookButtonLabel: "Fry Chicken Bonda",
      cookingButtonLabel: "Frying Stuffed Keema Bonda...",
    },
    emptyHint:
      "Choose dishes below to add onto your banana leaf, then tap to fry",
    cookedHint: "Crispy golden bonda ready! Add to your NetBite bag",
    ingredientsHeading: "Your Bonda Ingredients",
    addonsHeading: "Dishes to Add — Vadai, Bajji, Chicken 65 & Chutney",
    addonsSubtitle: "Pick extra veg or non-veg dishes to place around your banana leaf",
    ingredients: SNACK_INGREDIENTS,
    addons: SNACK_ADDONS,
    sides: SNACK_SIDES,
    kitchenSteps: ["Order placed", "Mixing batter", "Frying", "Ready"],
  },
  breakfast: {
    id: "breakfast",
    tabLabel: "Breakfast",
    timeBadge: "Morning Tiffin · Veg & Non-Veg",
    titlePrefix: "Build Your Own",
    titleAccent: "Breakfast Plate",
    subtitle:
      "Customize fluffy idlis, ghee roast dosa, or Madurai Chicken Kari Dosa with salna, omelette & chutneys.",
    dishLabel: "Morning Tiffin",
    sizes: {
      S: {
        id: "S",
        label: "Mini Tiffin",
        basePrice: 35,
        otherAppPrice: 54,
        portionNote: "2 Idli / Mini Roast",
      },
      M: {
        id: "M",
        label: "Standard Tiffin",
        basePrice: 45,
        otherAppPrice: 68,
        portionNote: "3 Idli / Classic Roast",
      },
      L: {
        id: "L",
        label: "Jumbo Tiffin",
        basePrice: 59,
        otherAppPrice: 89,
        portionNote: "4 Idli / Ghee Family Roast",
      },
    },
    rawImg: "/meals/bf-idli.png",
    rawAlt: "Soft steamed South Indian idlis",
    cookedImg: "/meals/bf-dosa.png",
    cookedAlt: "Crispy golden ghee roast dosa",
    rawStatusLabel: "Steamed Idlis",
    cookingStatusLabel: "Roasting on Tawa",
    cookedStatusLabel: "Golden Ghee Roast",
    cookButtonLabel: "Steam & Roast Tiffin",
    cookingButtonLabel: "Roasting Crisp on Hot Tawa...",
    nonVegVariant: {
      dishLabel: "Madurai Chicken Kari Dosa",
      sizes: {
        S: {
          id: "S",
          label: "Single Kari Dosa",
          basePrice: 75,
          otherAppPrice: 112,
          portionNote: "Classic Minced Chicken",
        },
        M: {
          id: "M",
          label: "Double Kari Dosa",
          basePrice: 99,
          otherAppPrice: 145,
          portionNote: "Extra Keema + Egg Layer",
        },
        L: {
          id: "L",
          label: "Madurai Feast Kari",
          basePrice: 129,
          otherAppPrice: 185,
          portionNote: "Loaded Keema & Ghee",
        },
      },
      rawImg: "/meals/bf-idli.png",
      rawAlt: "Tiffin base with spiced chicken keema",
      cookedImg: "/meals/nv-kari-dosa.png",
      cookedAlt: "Madurai golden crispy chicken kari dosa",
      rawStatusLabel: "Prepping Tawa",
      cookingStatusLabel: "Searing Kari Dosa",
      cookedStatusLabel: "Chicken Kari Dosa",
      cookButtonLabel: "Roast Kari Dosa",
      cookingButtonLabel: "Searing Chicken Keema on Dosa...",
    },
    emptyHint:
      "Choose extra dishes below to add onto your morning banana leaf, then tap to roast",
    cookedHint: "Hot morning plate roasted crisp! Add to your NetBite bag",
    ingredientsHeading: "Tiffin Batter, Ghee & Kari Toppings",
    addonsHeading: "Dishes to Add — Vadai, Omelette, Salna, Sambar & Chutneys",
    addonsSubtitle: "Pick extra tiffin dishes & steaming katori bowls to add to your leaf",
    ingredients: [
      {
        id: "bf-batter",
        name: "Rice Batter",
        price: 10,
        img: "/meals/ing-batter.png",
        particleColor: "#F9F6EE",
        isVeg: true,
      },
      {
        id: "bf-podi",
        name: "Idli Podi",
        price: 8,
        img: "/meals/ing-podi.png",
        particleColor: "#E05A24",
        isVeg: true,
      },
      {
        id: "bf-ghee",
        name: "Ghee Cashew",
        price: 15,
        img: "/meals/ing-ghee-cashew.png",
        particleColor: "#F5B82E",
        isVeg: true,
      },
      {
        id: "bf-coriander",
        name: "Curry Herbs",
        price: 5,
        img: "/meals/ing-coriander-chilli.png",
        particleColor: "#54B93B",
        isVeg: true,
      },
      {
        id: "bf-keema",
        name: "Chicken Keema",
        price: 35,
        img: "/meals/ing-keema.png",
        particleColor: "#A63A1E",
        isVeg: false,
      },
    ],
    addons: [
      {
        id: "bf-vadai",
        name: "Medu Vadai",
        fullName: "Medu Vadai (Breakfast Add-on)",
        price: 20,
        otherAppPrice: 32,
        img: "/bondabites/addon-vadai.png",
        plateImg: "/bondabites/plate-vadai.png",
        placement: "left",
        isVeg: true,
      },
      {
        id: "bf-omelette",
        name: "Omelette",
        fullName: "Masala Kalaki Omelette",
        price: 20,
        otherAppPrice: 35,
        img: "/meals/dinner-omelette.png",
        plateImg: "/meals/dinner-omelette.png",
        placement: "left",
        isVeg: false,
      },
      {
        id: "bf-kesari",
        name: "Rava Kesari",
        fullName: "Saffron Rava Kesari",
        price: 18,
        otherAppPrice: 30,
        img: "/meals/bf-kesari.png",
        plateImg: "/meals/bf-kesari.png",
        placement: "right",
        isVeg: true,
      },
      {
        id: "bf-salna",
        name: "Chicken Salna",
        fullName: "Madurai Chicken Salna",
        price: 25,
        otherAppPrice: 45,
        img: "/meals/dinner-salna.png",
        plateImg: "/meals/dinner-salna.png",
        placement: "bowl",
        isVeg: false,
      },
      {
        id: "bf-sambar",
        name: "Hot Sambar",
        fullName: "Tiffin Vegetable Sambar",
        price: 0,
        otherAppPrice: 12,
        img: "/meals/bf-sambar.png",
        plateImg: "/meals/bf-sambar.png",
        placement: "bowl",
        isVeg: true,
      },
      {
        id: "bf-coconut",
        name: "Coconut",
        fullName: "Coconut Chutney",
        price: 0,
        otherAppPrice: 10,
        img: "/bondabites/addon-chutney-coconut.png",
        plateImg: "/bondabites/plate-chutney-coconut.png",
        placement: "bowl",
        isVeg: true,
      },
    ],
    sides: [
      {
        id: "side-coffee",
        name: "Filter Coffee",
        price: 15,
        otherAppPrice: 28,
        img: "/bondabites/side-coffee.png",
        description: "Brass dabarah degree kaapi",
        isVeg: true,
      },
      {
        id: "side-bf-kari-dosa",
        name: "Kari Dosa",
        price: 99,
        otherAppPrice: 145,
        img: "/meals/nv-kari-dosa.png",
        description: "Madurai minced chicken dosa",
        isVeg: false,
      },
      {
        id: "side-dn-omelette",
        name: "Masala Omelette",
        price: 20,
        otherAppPrice: 35,
        img: "/meals/dinner-omelette.png",
        description: "Fluffy onion-chilli masala omelette",
        isVeg: false,
      },
      {
        id: "side-tea",
        name: "Masala Tea",
        price: 12,
        otherAppPrice: 22,
        img: "/bondabites/side-tea.png",
        description: "Hot kulhad chai",
        isVeg: true,
      },
      {
        id: "side-bf-idli",
        name: "Extra Idli Pair",
        price: 24,
        otherAppPrice: 38,
        img: "/meals/bf-idli.png",
        description: "Two soft steamed rice idlis",
        isVeg: true,
      },
    ],
    kitchenSteps: ["Order placed", "Pouring batter", "Roasting crisp", "Ready"],
  },
  meals: {
    id: "meals",
    tabLabel: "Meals",
    timeBadge: "Banana Leaf Meals · Veg & Non-Veg Virundhu",
    titlePrefix: "Build Your Own",
    titleAccent: "Banana Leaf Meals",
    subtitle:
      "Start with steaming Ponni rice, add ghee, sambar & payasam — or upgrade to Kari Meals with Vanjaram Fish Fry & Mutton Chukka.",
    dishLabel: "Banana Leaf Meals",
    sizes: {
      S: {
        id: "S",
        label: "Mini Meals",
        basePrice: 75,
        otherAppPrice: 108,
        portionNote: "Compact Rice & Curries",
      },
      M: {
        id: "M",
        label: "Full Meals",
        basePrice: 99,
        otherAppPrice: 142,
        portionNote: "Classic South Indian Saapadu",
      },
      L: {
        id: "L",
        label: "Virundhu Meals",
        basePrice: 129,
        otherAppPrice: 185,
        portionNote: "Extra Rice + Feast Sides",
      },
    },
    rawImg: "/meals/meals-rice.png",
    rawAlt: "Fresh steamed Ponni white rice mound",
    cookedImg: "/meals/meals-rice.png",
    cookedAlt: "Steaming hot Ponni rice meals served on banana leaf",
    rawStatusLabel: "Steamed Ponni Rice",
    cookingStatusLabel: "Tempering Tadka",
    cookedStatusLabel: "Hot Meals Served",
    cookButtonLabel: "Serve Hot Meals",
    cookingButtonLabel: "Pouring Hot Ghee & Tadka...",
    nonVegVariant: {
      dishLabel: "Non-Veg Kari Meals",
      sizes: {
        S: {
          id: "S",
          label: "Mini Kari Meals",
          basePrice: 129,
          otherAppPrice: 185,
          portionNote: "Rice + Chicken Kulambu",
        },
        M: {
          id: "M",
          label: "Full Kari Meals",
          basePrice: 169,
          otherAppPrice: 238,
          portionNote: "Rice + Chicken & Fish Gravy",
        },
        L: {
          id: "L",
          label: "Kari Virundhu Feast",
          basePrice: 219,
          otherAppPrice: 305,
          portionNote: "Unlimited Style Non-Veg Feast",
        },
      },
      rawImg: "/meals/meals-rice.png",
      rawAlt: "Steamed Ponni rice ready for kari gravies",
      cookedImg: "/meals/meals-rice.png",
      cookedAlt: "Hot Non-Veg Kari Meals served on banana leaf",
      rawStatusLabel: "Ponni Rice Base",
      cookingStatusLabel: "Simmering Kari",
      cookedStatusLabel: "Kari Meals Plated",
      cookButtonLabel: "Serve Kari Meals",
      cookingButtonLabel: "Plating Hot Kari Gravies...",
    },
    emptyHint:
      "Choose fish fry, mutton chukka, poriyal & katori dishes below to add onto your banana leaf",
    cookedHint: "Steaming South Indian meals plated fresh! Add to your NetBite bag",
    ingredientsHeading: "Rice Toppings & Kari Pour",
    addonsHeading: "Dishes to Add — Fish Fry, Mutton Chukka, Poriyal & Curries",
    addonsSubtitle: "Arrange crispy non-veg fries & traditional katori dishes around your meals",
    ingredients: [
      {
        id: "ml-ghee",
        name: "Ghee & Paruppu",
        price: 15,
        img: "/meals/meals-paruppu.png",
        particleColor: "#F5C032",
        isVeg: true,
      },
      {
        id: "ml-podi",
        name: "Paruppu Podi",
        price: 8,
        img: "/meals/ing-podi.png",
        particleColor: "#DF5824",
        isVeg: true,
      },
      {
        id: "ml-onion",
        name: "Crispy Shallots",
        price: 10,
        img: "/meals/ing-fried-onion.png",
        particleColor: "#B66E2E",
        isVeg: true,
      },
      {
        id: "ml-keema",
        name: "Mutton Keema",
        price: 45,
        img: "/meals/ing-keema.png",
        particleColor: "#9B3418",
        isVeg: false,
      },
      {
        id: "ml-garlic",
        name: "Pepper Garlic",
        price: 8,
        img: "/meals/ing-pepper-garlic.png",
        particleColor: "#8E6E46",
        isVeg: true,
      },
    ],
    addons: [
      {
        id: "ml-fish-fry",
        name: "Fish Fry",
        fullName: "Vanjaram Tawa Fish Fry",
        price: 75,
        otherAppPrice: 115,
        img: "/meals/nv-fish-fry.png",
        plateImg: "/meals/nv-fish-fry.png",
        placement: "left",
        isVeg: false,
      },
      {
        id: "ml-mutton-chukka",
        name: "Mutton Chukka",
        fullName: "Chettinad Mutton Chukka",
        price: 85,
        otherAppPrice: 130,
        img: "/meals/nv-mutton-chukka.png",
        plateImg: "/meals/nv-mutton-chukka.png",
        placement: "right",
        isVeg: false,
      },
      {
        id: "ml-appalam",
        name: "Appalam",
        fullName: "Crispy Fried Appalam",
        price: 0,
        otherAppPrice: 12,
        img: "/meals/meals-appalam.png",
        plateImg: "/meals/meals-appalam.png",
        placement: "left",
        isVeg: true,
      },
      {
        id: "ml-poriyal",
        name: "Poriyal",
        fullName: "Beans Coconut Poriyal",
        price: 15,
        otherAppPrice: 28,
        img: "/meals/meals-poriyal.png",
        plateImg: "/meals/meals-poriyal.png",
        placement: "right",
        isVeg: true,
      },
      {
        id: "ml-sambar",
        name: "Sambar",
        fullName: "Drumstick Sambar",
        price: 0,
        otherAppPrice: 15,
        img: "/meals/meals-sambar.png",
        plateImg: "/meals/meals-sambar.png",
        placement: "bowl",
        isVeg: true,
      },
      {
        id: "ml-salna",
        name: "Chicken Gravy",
        fullName: "Nattu Kozhi Chicken Salna",
        price: 35,
        otherAppPrice: 60,
        img: "/meals/dinner-salna.png",
        plateImg: "/meals/dinner-salna.png",
        placement: "bowl",
        isVeg: false,
      },
      {
        id: "ml-payasam",
        name: "Payasam",
        fullName: "Semiya Cashew Payasam",
        price: 25,
        otherAppPrice: 40,
        img: "/meals/meals-payasam.png",
        plateImg: "/meals/meals-payasam.png",
        placement: "bowl",
        isVeg: true,
      },
    ],
    sides: [
      {
        id: "side-ml-fish",
        name: "Vanjaram Fish",
        price: 75,
        otherAppPrice: 115,
        img: "/meals/nv-fish-fry.png",
        description: "Tawa seared masala seer fish",
        isVeg: false,
      },
      {
        id: "side-ml-mutton",
        name: "Mutton Chukka",
        price: 85,
        otherAppPrice: 130,
        img: "/meals/nv-mutton-chukka.png",
        description: "Spicy Chettinad mutton roast",
        isVeg: false,
      },
      {
        id: "side-ml-kuzhambu",
        name: "Kara Kuzhambu",
        price: 20,
        otherAppPrice: 35,
        img: "/meals/meals-kuzhambu.png",
        description: "Tangy shallot tamarind kuzhambu",
        isVeg: true,
      },
      {
        id: "side-ml-curd",
        name: "Thick Curd",
        price: 15,
        otherAppPrice: 25,
        img: "/meals/meals-curd.png",
        description: "Chilled curd with tadka & chilli",
        isVeg: true,
      },
      {
        id: "side-sweet-poli",
        name: "Sweet poli",
        price: 25,
        otherAppPrice: 38,
        img: "/bondabites/side-sweet-poli.png",
        description: "Warm jaggery-stuffed festive poli",
        isVeg: true,
      },
    ],
    kitchenSteps: ["Order placed", "Packing curries", "Tempering hot", "Ready"],
  },
  lunch: {
    id: "lunch",
    tabLabel: "Lunch",
    timeBadge: "Afternoon Dum Handi · Veg & Non-Veg",
    titlePrefix: "Build Your Own",
    titleAccent: "Lunch Biryani",
    subtitle:
      "Layer fragrant dum biryani with saffron, birista & ghee — pair with Chicken 65, Mutton Chukka, Fish Fry & Masala Egg.",
    dishLabel: "Veg Dum Biryani",
    sizes: {
      S: {
        id: "S",
        label: "Quarter Dum",
        basePrice: 110,
        otherAppPrice: 155,
        portionNote: "Light Solo Portion",
      },
      M: {
        id: "M",
        label: "Regular Dum",
        basePrice: 149,
        otherAppPrice: 210,
        portionNote: "Full Classic Handi",
      },
      L: {
        id: "L",
        label: "Royal Bucket",
        basePrice: 189,
        otherAppPrice: 265,
        portionNote: "Generous Feast Portion",
      },
    },
    rawImg: "/meals/lunch-biryani.png",
    rawAlt: "Aromatic dum biryani layered rice",
    cookedImg: "/meals/lunch-biryani.png",
    cookedAlt: "Steaming saffron dum biryani platter",
    rawStatusLabel: "Layered Dum Rice",
    cookingStatusLabel: "Unsealing Dum",
    cookedStatusLabel: "Steaming Dum Ready",
    cookButtonLabel: "Unseal Dum Pot",
    cookingButtonLabel: "Unsealing Steaming Dum Handi...",
    nonVegVariant: {
      dishLabel: "Chicken & Mutton Dum Biryani",
      sizes: {
        S: {
          id: "S",
          label: "Quarter Chicken Dum",
          basePrice: 149,
          otherAppPrice: 210,
          portionNote: "Tender Chicken Piece + Egg",
        },
        M: {
          id: "M",
          label: "Classic Chicken Dum",
          basePrice: 189,
          otherAppPrice: 265,
          portionNote: "2 Succulent Pieces + Brinjal",
        },
        L: {
          id: "L",
          label: "Royal Mutton Dum",
          basePrice: 249,
          otherAppPrice: 349,
          portionNote: "Slow-Cooked Mutton Cuts",
        },
      },
      rawImg: "/meals/lunch-biryani.png",
      rawAlt: "Dum handi layered with spiced chicken & saffron",
      cookedImg: "/meals/lunch-biryani.png",
      cookedAlt: "Steaming non-veg chicken & mutton dum biryani",
      rawStatusLabel: "Non-Veg Dum Handi",
      cookingStatusLabel: "Unsealing Dum",
      cookedStatusLabel: "Non-Veg Dum Ready",
      cookButtonLabel: "Unseal Non-Veg Dum",
      cookingButtonLabel: "Unsealing Steaming Meat Dum...",
    },
    emptyHint:
      "Choose chicken 65, mutton chukka, egg & raita dishes below to add onto your banana leaf",
    cookedHint: "Fragrant dum biryani unsealed hot! Add to your NetBite bag",
    ingredientsHeading: "Biryani Garnishes & Meat Masala",
    addonsHeading: "Dishes to Add — Chicken 65, Mutton Chukka, Egg & Raita",
    addonsSubtitle: "Place sizzling non-veg starters & cooling bowls around your biryani",
    ingredients: [
      {
        id: "ln-saffron",
        name: "Saffron & Mint",
        price: 12,
        img: "/meals/ing-saffron-mint.png",
        particleColor: "#50B83C",
        isVeg: true,
      },
      {
        id: "ln-birista",
        name: "Birista Onion",
        price: 10,
        img: "/meals/ing-fried-onion.png",
        particleColor: "#B86E30",
        isVeg: true,
      },
      {
        id: "ln-ghee",
        name: "Ghee Cashew",
        price: 18,
        img: "/meals/ing-ghee-cashew.png",
        particleColor: "#F5B82E",
        isVeg: true,
      },
      {
        id: "ln-keema",
        name: "Mutton Roast",
        price: 55,
        img: "/meals/ing-keema.png",
        particleColor: "#A63A1E",
        isVeg: false,
      },
      {
        id: "ln-spice",
        name: "Pepper Garlic",
        price: 8,
        img: "/meals/ing-pepper-garlic.png",
        particleColor: "#755233",
        isVeg: true,
      },
    ],
    addons: [
      {
        id: "ln-chicken65",
        name: "Chicken 65",
        fullName: "Crispy Chicken 65",
        price: 55,
        otherAppPrice: 85,
        img: "/meals/lunch-chicken65.png",
        plateImg: "/meals/lunch-chicken65.png",
        placement: "left",
        isVeg: false,
      },
      {
        id: "ln-fish",
        name: "Fish Fry",
        fullName: "Vanjaram Tawa Fish Fry",
        price: 75,
        otherAppPrice: 115,
        img: "/meals/nv-fish-fry.png",
        plateImg: "/meals/nv-fish-fry.png",
        placement: "left",
        isVeg: false,
      },
      {
        id: "ln-egg",
        name: "Masala Egg",
        fullName: "Spiced Boiled Egg",
        price: 15,
        otherAppPrice: 25,
        img: "/meals/lunch-egg.png",
        plateImg: "/meals/lunch-egg.png",
        placement: "right",
        isVeg: false,
      },
      {
        id: "ln-raita",
        name: "Onion Raita",
        fullName: "Chilled Onion Raita",
        price: 0,
        otherAppPrice: 15,
        img: "/meals/lunch-raita.png",
        plateImg: "/meals/lunch-raita.png",
        placement: "bowl",
        isVeg: true,
      },
      {
        id: "ln-brinjal",
        name: "Brinjal Curry",
        fullName: "Ennai Kathirikai Gravy",
        price: 15,
        otherAppPrice: 30,
        img: "/meals/lunch-brinjal.png",
        plateImg: "/meals/lunch-brinjal.png",
        placement: "bowl",
        isVeg: true,
      },
      {
        id: "ln-halwa",
        name: "Bread Halwa",
        fullName: "Ghee Cashew Bread Halwa",
        price: 25,
        otherAppPrice: 45,
        img: "/meals/lunch-halwa.png",
        plateImg: "/meals/lunch-halwa.png",
        placement: "bowl",
        isVeg: true,
      },
    ],
    sides: [
      {
        id: "side-ln-c65",
        name: "Chicken 65",
        price: 55,
        otherAppPrice: 85,
        img: "/meals/lunch-chicken65.png",
        description: "Crispy curry-leaf tossed Chicken 65",
        isVeg: false,
      },
      {
        id: "side-ml-mutton",
        name: "Mutton Chukka",
        price: 85,
        otherAppPrice: 130,
        img: "/meals/nv-mutton-chukka.png",
        description: "Chettinad mutton pepper roast",
        isVeg: false,
      },
      {
        id: "side-ln-egg",
        name: "Masala Egg",
        price: 15,
        otherAppPrice: 25,
        img: "/meals/lunch-egg.png",
        description: "Roasted masala boiled egg halves",
        isVeg: false,
      },
      {
        id: "side-ln-halwa",
        name: "Bread Halwa",
        price: 25,
        otherAppPrice: 45,
        img: "/meals/lunch-halwa.png",
        description: "Rich ghee-roasted bread halwa",
        isVeg: true,
      },
      {
        id: "side-coffee",
        name: "Filter Coffee",
        price: 15,
        otherAppPrice: 28,
        img: "/bondabites/side-coffee.png",
        description: "Post-lunch degree kaapi",
        isVeg: true,
      },
    ],
    kitchenSteps: ["Order placed", "Layering dum", "Sealing handi", "Ready"],
  },
  dinner: {
    id: "dinner",
    tabLabel: "Dinner",
    timeBadge: "Night Tawa · Veg & Non-Veg",
    titlePrefix: "Build Your Own",
    titleAccent: "Dinner Tawa",
    subtitle:
      "Sizzle flaky Malabar parotta & chapathi with Chicken Salna, Mutton Chukka, Omelette & Paneer Masala.",
    dishLabel: "Dinner Parotta & Tawa",
    sizes: {
      S: {
        id: "S",
        label: "2 Parottas",
        basePrice: 45,
        otherAppPrice: 68,
        portionNote: "Light Night Plate",
      },
      M: {
        id: "M",
        label: "3 Parottas",
        basePrice: 65,
        otherAppPrice: 95,
        portionNote: "Classic Dinner Set",
      },
      L: {
        id: "L",
        label: "4 Parotta Feast",
        basePrice: 89,
        otherAppPrice: 128,
        portionNote: "Extra Flaky Feast",
      },
    },
    rawImg: "/meals/dinner-chapathi.png",
    rawAlt: "Soft whole wheat toasted chapathis",
    cookedImg: "/meals/dinner-parotta.png",
    cookedAlt: "Flaky golden layered Malabar parottas",
    rawStatusLabel: "Soft Tawa Breads",
    cookingStatusLabel: "Sizzling on Tawa",
    cookedStatusLabel: "Flaky Golden Parotta",
    cookButtonLabel: "Toss on Hot Tawa",
    cookingButtonLabel: "Flaking Golden on Hot Tawa...",
    nonVegVariant: {
      dishLabel: "Madurai Kari Parotta Feast",
      sizes: {
        S: {
          id: "S",
          label: "2 Parotta + Salna",
          basePrice: 79,
          otherAppPrice: 115,
          portionNote: "Classic Night Combo",
        },
        M: {
          id: "M",
          label: "3 Parotta + Kari",
          basePrice: 109,
          otherAppPrice: 158,
          portionNote: "Madurai Salna + Flaky Base",
        },
        L: {
          id: "L",
          label: "4 Parotta Kari Feast",
          basePrice: 145,
          otherAppPrice: 210,
          portionNote: "Loaded Non-Veg Night Feast",
        },
      },
      rawImg: "/meals/dinner-chapathi.png",
      rawAlt: "Tawa breads ready for chicken salna toss",
      cookedImg: "/meals/dinner-parotta.png",
      cookedAlt: "Flaky golden parottas for kari salna",
      rawStatusLabel: "Heating Night Tawa",
      cookingStatusLabel: "Tossing with Salna",
      cookedStatusLabel: "Kari Parotta Ready",
      cookButtonLabel: "Toss Kari Parotta",
      cookingButtonLabel: "Flaking Hot with Pepper & Salna...",
    },
    emptyHint:
      "Choose salna, mutton chukka, omelette, kurma & paneer dishes below to add onto your banana leaf",
    cookedHint: "Flaky hot parottas tossed fresh! Add to your NetBite bag",
    ingredientsHeading: "Tawa Butter, Keema & Spice Finishes",
    addonsHeading: "Dishes to Add — Salna, Mutton Chukka, Omelette, Kurma & Paneer",
    addonsSubtitle: "Pick fiery non-veg fries, rich gravies & tawa dishes for your leaf",
    ingredients: [
      {
        id: "dn-ghee",
        name: "Ghee Cashew",
        price: 12,
        img: "/meals/ing-ghee-cashew.png",
        particleColor: "#F5B82E",
        isVeg: true,
      },
      {
        id: "dn-butter",
        name: "Butter Melt",
        price: 12,
        img: "/meals/ing-butter.png",
        particleColor: "#F9E28C",
        isVeg: true,
      },
      {
        id: "dn-pepper",
        name: "Pepper Garlic",
        price: 10,
        img: "/meals/ing-pepper-garlic.png",
        particleColor: "#8A6642",
        isVeg: true,
      },
      {
        id: "dn-keema",
        name: "Chicken Keema",
        price: 45,
        img: "/meals/ing-keema.png",
        particleColor: "#A63A1E",
        isVeg: false,
      },
      {
        id: "dn-herbs",
        name: "Herb Chilli",
        price: 6,
        img: "/meals/ing-coriander-chilli.png",
        particleColor: "#54B93B",
        isVeg: true,
      },
    ],
    addons: [
      {
        id: "dn-omelette",
        name: "Omelette",
        fullName: "Masala Kalaki Omelette",
        price: 20,
        otherAppPrice: 35,
        img: "/meals/dinner-omelette.png",
        plateImg: "/meals/dinner-omelette.png",
        placement: "left",
        isVeg: false,
      },
      {
        id: "dn-mutton",
        name: "Mutton Chukka",
        fullName: "Chettinad Mutton Chukka",
        price: 85,
        otherAppPrice: 130,
        img: "/meals/nv-mutton-chukka.png",
        plateImg: "/meals/nv-mutton-chukka.png",
        placement: "right",
        isVeg: false,
      },
      {
        id: "dn-chapathi",
        name: "2× Chapathi",
        fullName: "Soft Wheat Chapathi Pair",
        price: 25,
        otherAppPrice: 40,
        img: "/meals/dinner-chapathi.png",
        plateImg: "/meals/dinner-chapathi.png",
        placement: "right",
        isVeg: true,
      },
      {
        id: "dn-salna",
        name: "Chicken Salna",
        fullName: "Madurai Chicken Salna",
        price: 25,
        otherAppPrice: 45,
        img: "/meals/dinner-salna.png",
        plateImg: "/meals/dinner-salna.png",
        placement: "bowl",
        isVeg: false,
      },
      {
        id: "dn-kurma",
        name: "Veg Kurma",
        fullName: "Coconut Cashew Veg Kurma",
        price: 0,
        otherAppPrice: 18,
        img: "/meals/dinner-kurma.png",
        plateImg: "/meals/dinner-kurma.png",
        placement: "bowl",
        isVeg: true,
      },
      {
        id: "dn-paneer",
        name: "Paneer Bowl",
        fullName: "Paneer Butter Masala",
        price: 45,
        otherAppPrice: 75,
        img: "/meals/dinner-paneer.png",
        plateImg: "/meals/dinner-paneer.png",
        placement: "bowl",
        isVeg: true,
      },
    ],
    sides: [
      {
        id: "side-dn-omelette",
        name: "Masala Omelette",
        price: 20,
        otherAppPrice: 35,
        img: "/meals/dinner-omelette.png",
        description: "Fluffy onion-chilli masala omelette",
        isVeg: false,
      },
      {
        id: "side-ln-c65",
        name: "Chicken 65",
        price: 55,
        otherAppPrice: 85,
        img: "/meals/lunch-chicken65.png",
        description: "Crispy curry-leaf tossed Chicken 65",
        isVeg: false,
      },
      {
        id: "side-ml-mutton",
        name: "Mutton Chukka",
        price: 85,
        otherAppPrice: 130,
        img: "/meals/nv-mutton-chukka.png",
        description: "Chettinad mutton pepper roast",
        isVeg: false,
      },
      {
        id: "side-dn-paneer",
        name: "Paneer Masala",
        price: 45,
        otherAppPrice: 75,
        img: "/meals/dinner-paneer.png",
        description: "Creamy paneer butter masala bowl",
        isVeg: true,
      },
      {
        id: "side-tea",
        name: "Masala Tea",
        price: 12,
        otherAppPrice: 22,
        img: "/bondabites/side-tea.png",
        description: "Night kulhad masala chai",
        isVeg: true,
      },
    ],
    kitchenSteps: ["Order placed", "Kneading dough", "Tossing on tawa", "Ready"],
  },
};

export const MEAL_COURSE_ORDER: MealCategoryId[] = [
  "breakfast",
  "meals",
  "lunch",
  "dinner",
  "snacks",
];

export const COOLING_QUICK_ADD_ITEMS: SnackSideOption[] = [
  {
    id: "side-cold-coffee",
    name: "Iced Cold Coffee",
    price: 45,
    otherAppPrice: 75,
    img: "/images/food/coffee.jpg",
    description: "Chilled Madras degree cold coffee",
    isVeg: true,
  },
  {
    id: "side-ml-curd",
    name: "Cooling Curd",
    price: 15,
    otherAppPrice: 25,
    img: "/meals/meals-curd.png",
    description: "Chilled curd cup with tadka & chilli",
    isVeg: true,
  },
  {
    id: "side-cool-raita",
    name: "Onion Raita",
    price: 15,
    otherAppPrice: 28,
    img: "/meals/lunch-raita.png",
    description: "Chilled onion & roasted jeera raita",
    isVeg: true,
  },
  {
    id: "side-cool-payasam",
    name: "Semiya Payasam",
    price: 25,
    otherAppPrice: 40,
    img: "/meals/meals-payasam.png",
    description: "Sweet cooling cardamom cashew payasam",
    isVeg: true,
  },
  {
    id: "side-cool-dessert",
    name: "Gulab Jamun Cup",
    price: 35,
    otherAppPrice: 55,
    img: "/images/food/dessert.jpg",
    description: "Quick sweet treat before dispatch",
    isVeg: true,
  },
];

export const ALL_MENU_SIDES: SnackSideOption[] = Array.from(
  new Map(
    [
      ...MEAL_COURSE_ORDER.flatMap((id) => MEAL_COURSES[id].sides),
      ...COOLING_QUICK_ADD_ITEMS,
    ].map((s) => [s.id, s])
  ).values()
);

/** Resolves the primary meal course from item IDs without letting `side-ln-*` override builder mains. */
export function resolveCourseFromItemIds(
  itemIds: string[]
): MealCourseConfig {
  for (const id of itemIds) {
    if (id.startsWith("lunch-")) return MEAL_COURSES.lunch;
    if (id.startsWith("meals-")) return MEAL_COURSES.meals;
    if (id.startsWith("dinner-")) return MEAL_COURSES.dinner;
    if (id.startsWith("breakfast-")) return MEAL_COURSES.breakfast;
    if (id.startsWith("snacks-")) return MEAL_COURSES.snacks;
  }
  const nonSideJoined = itemIds
    .filter((id) => !id.startsWith("side-"))
    .join(" ");
  if (nonSideJoined.includes("lunch-") || nonSideJoined.includes("ln-")) {
    return MEAL_COURSES.lunch;
  }
  if (nonSideJoined.includes("meals-") || nonSideJoined.includes("ml-")) {
    return MEAL_COURSES.meals;
  }
  if (nonSideJoined.includes("dinner-") || nonSideJoined.includes("dn-")) {
    return MEAL_COURSES.dinner;
  }
  if (nonSideJoined.includes("breakfast-") || nonSideJoined.includes("bf-")) {
    return MEAL_COURSES.breakfast;
  }
  return MEAL_COURSES.snacks;
}

/** Resolves contextual sides in CartDrawer / OrderTracker2D based on what meal course is in the bag/order. */
export function getContextualSidesForItems(
  itemIds: string[]
): SnackSideOption[] {
  return resolveCourseFromItemIds(itemIds).sides;
}

export const SPEED_UP_MENU_ITEM_ID = "bb-priority-speed-up";

export const SPEED_UP_MENU_ITEM: NetBiteMenuItem = {
  id: SPEED_UP_MENU_ITEM_ID,
  restaurant_id: "nb-bondabites-kitchen",
  name: "Make it faster (Priority Kadai Queue)",
  description: "Instant priority lane with zero kitchen wait",
  offline_price: 10,
  other_app_price: 25,
  is_veg: true,
  image_url: "/bondabites/fried-bonda.png",
};

export function sideOptionToMenuItem(
  side: SnackSideOption,
  restaurantId = "nb-bondabites-kitchen"
): NetBiteMenuItem {
  return {
    id: side.id,
    restaurant_id: restaurantId,
    name: side.name,
    description: side.description,
    offline_price: side.price,
    other_app_price: side.otherAppPrice,
    is_veg: side.isVeg,
    image_url: side.img,
  };
}

export const BONDABITES_LIVE_KITCHEN_UUID =
  "b0bda000-1111-4000-8000-000000000001";

export function isLiveKitchenRestaurantId(
  restaurantId: string | null | undefined
): boolean {
  return (
    restaurantId === "nb-bondabites-kitchen" ||
    restaurantId === BONDABITES_LIVE_KITCHEN_UUID
  );
}

export function isSameCartRestaurant(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return isLiveKitchenRestaurantId(a) && isLiveKitchenRestaurantId(b);
}

export const BONDABITES_KITCHEN: NetBiteRestaurant = {
  id: "nb-bondabites-kitchen",
  name: "NetBite Live Kitchen · All-Day Leaf",
  category: "South Indian Tiffin",
  cuisines: ["Breakfast", "Meals", "Lunch Biryani", "Dinner Tawa", "Snacks", "Non-Veg"],
  zone: "OMR",
  address: "Thoraipakkam OMR Counter · Live Veg & Non-Veg Kitchen",
  lat: 12.9369,
  lng: 80.2367,
  prep_mins: 15,
  rating: 4.9,
  verified_menu: true,
  is_veg_only: false,
  cover_image: "/bondabites/fried-bonda.png",
  tagline:
    "Live Build-Your-Own Veg & Non-Veg Breakfast, Meals, Lunch, Dinner & Snacks on banana leaf · ₹0 Markup.",
  commission_rate: 0,
  items: [
    ...ALL_MENU_SIDES.map((s) =>
      sideOptionToMenuItem(s, "nb-bondabites-kitchen")
    ),
    SPEED_UP_MENU_ITEM,
  ],
};

export interface ResolvedCatalogOrderItem {
  menu_item_id: string;
  name: string;
  offline_price: number;
  other_app_price: number;
  is_veg: boolean;
}

function matchUniqueIngredients(
  segment: string,
  ingredients: SnackIngredientOption[]
): SnackIngredientOption[] | null {
  if (segment === "base") return [];
  const used = new Set<string>();
  function dfs(rest: string): SnackIngredientOption[] | null {
    for (const ing of ingredients) {
      if (used.has(ing.id)) continue;
      if (rest === ing.id) return [ing];
      if (rest.startsWith(`${ing.id}-`)) {
        used.add(ing.id);
        const tail = dfs(rest.slice(ing.id.length + 1));
        used.delete(ing.id);
        if (tail) return [ing, ...tail];
      }
    }
    return null;
  }
  return dfs(segment);
}

/** Resolves and computes authoritative counter pricing for any builder/side/speed-up item ID. */
export function resolveBuilderCatalogItem(
  menuItemId: string
): ResolvedCatalogOrderItem | null {
  if (menuItemId === SPEED_UP_MENU_ITEM_ID) {
    return {
      menu_item_id: SPEED_UP_MENU_ITEM.id,
      name: SPEED_UP_MENU_ITEM.name,
      offline_price: SPEED_UP_MENU_ITEM.offline_price,
      other_app_price: SPEED_UP_MENU_ITEM.other_app_price,
      is_veg: true,
    };
  }

  const side = ALL_MENU_SIDES.find((s) => s.id === menuItemId);
  if (side) {
    return {
      menu_item_id: side.id,
      name: side.name,
      offline_price: side.price,
      other_app_price: side.otherAppPrice,
      is_veg: side.isVeg,
    };
  }

  const addonMatch = /^(snacks|breakfast|meals|lunch|dinner)-addon-(.+)$/.exec(
    menuItemId
  );
  if (addonMatch) {
    const course = MEAL_COURSES[addonMatch[1] as MealCategoryId];
    const addon = course.addons.find((a) => a.id === addonMatch[2]);
    if (!addon) return null;
    return {
      menu_item_id: menuItemId,
      name: addon.fullName,
      offline_price: addon.price,
      other_app_price: addon.otherAppPrice,
      is_veg: addon.isVeg,
    };
  }

  const plateMatch =
    /^(snacks|breakfast|meals|lunch|dinner)-(?:(veg|nv)-)?(S|M|L)-(.+)$/.exec(
      menuItemId
    );
  if (!plateMatch) return null;

  const course = MEAL_COURSES[plateMatch[1] as MealCategoryId];
  const baseTag = plateMatch[2] ?? "veg";
  const sizeId = plateMatch[3] as SnackSizeId;
  const ings = matchUniqueIngredients(plateMatch[4], course.ingredients);
  if (!ings) return null;

  const variant = baseTag === "nv" ? course.nonVegVariant : course;
  const sizeMeta = variant.sizes[sizeId];
  const ingsSum = ings.reduce((s, ing) => s + ing.price, 0);
  const ingsLabel = ings.map((ing) => ing.name).join(", ");

  return {
    menu_item_id: menuItemId,
    name:
      ings.length > 0
        ? `${variant.dishLabel} · ${sizeMeta.label} (${ingsLabel})`
        : `${variant.dishLabel} · ${sizeMeta.label}`,
    offline_price: sizeMeta.basePrice + ingsSum,
    other_app_price: sizeMeta.otherAppPrice + Math.round(ingsSum * 1.4),
    is_veg: baseTag === "veg" && ings.every((ing) => ing.isVeg),
  };
}

export interface GenericCartLine {
  item: NetBiteMenuItem;
  restaurant: NetBiteRestaurant;
  quantity: number;
}

/** Appends configured custom snack/meal + plate add-ons into cart lines cleanly. */
export function appendConfiguredItemsToCart<T extends GenericCartLine>(
  prev: T[],
  restaurant: NetBiteRestaurant,
  items: NetBiteMenuItem[]
): T[] {
  const next =
    prev.length > 0 && prev[0].restaurant.id !== restaurant.id ? [] : [...prev];
  for (const item of items) {
    const idx = next.findIndex((l) => l.item.id === item.id);
    if (idx >= 0) {
      next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
    } else {
      next.push({ restaurant, item, quantity: 1 } as T);
    }
  }
  return next;
}

/** Appends a quick-add item or priority speed-up into an active NetBiteOrder and recalculates totals. */
export function appendWaitItemToOrder(
  prev: NetBiteOrder,
  item: {
    menu_item_id: string;
    name: string;
    offline_price: number;
    other_app_price: number;
    is_veg: boolean;
  }
): NetBiteOrder {
  const idx = prev.items.findIndex((i) => i.menu_item_id === item.menu_item_id);
  const nextItems =
    idx >= 0
      ? prev.items.map((i, k) =>
          k === idx ? { ...i, quantity: i.quantity + 1 } : i
        )
      : [...prev.items, { ...item, quantity: 1 }];

  const itemTotal = nextItems.reduce(
    (s, i) => s + i.offline_price * i.quantity,
    0
  );
  const otherItemTotal = nextItems.reduce(
    (s, i) => s + i.other_app_price * i.quantity,
    0
  );
  const qtyTotal = nextItems.reduce((s, i) => s + i.quantity, 0);
  const grandTotal = itemTotal + prev.platform_fee + prev.delivery_fee;
  const otherAppsTotal =
    otherItemTotal + qtyTotal * 12 + 45 + prev.delivery_fee;

  return {
    ...prev,
    items: nextItems,
    item_total: itemTotal,
    grand_total: grandTotal,
    other_apps_total: otherAppsTotal,
    savings: Math.max(0, otherAppsTotal - grandTotal),
  };
}

/** Marks an active NetBiteOrder as cancelled within the 2-minute cooling window. */
export function cancelNetBiteOrder(
  prev: NetBiteOrder,
  reason?: string
): NetBiteOrder {
  const cancelledAt = new Date().toISOString();
  return {
    ...prev,
    status: "CANCELLED",
    live_status: "cancelled",
    payment_status:
      prev.payment_status === "paid" ? "refunded" : (prev.payment_status ?? "pending"),
    cancelled_at: cancelledAt,
    cancel_reason:
      reason?.trim() || "Cancelled by customer within 2-minute cooling window",
  };
}
