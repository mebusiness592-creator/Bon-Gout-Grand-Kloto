export type Section = "restaurant" | "huile";
export type Role = "customer" | "staff" | "admin";

export type ComposedDish = { id: string; name: string; description?: string; image?: string; price: number; components: string[] };
export type PortionFormat = { id: string; name: string; price: number };
export type Product = {
  _id: string; name: string; description?: string; price: number; promoPrice?: number | null;
  section: Section; categoryId?: string | null; categoryIds?: string[]; category?: string;
  images?: string[]; imageUrl?: string; available: boolean; draft?: boolean; draftData?: Record<string, unknown>; aiGenerated?: boolean; featured?: boolean; homeFeatured?: boolean;
  format?: string; stock?: number | null; createdAt?: string;
  priceMax?: number | null; portionFormats?: PortionFormat[]; variants?: Variant[]; videos?: string[];
  optionGroups?: OptionGroup[]; composedDishes?: ComposedDish[]; allowMultipleVariants?: boolean; requireMandatoryExtra?: boolean; mealTime?: "matin" | "midi" | "soir" | null; dailyPushReference?: boolean;
};
/** Un accompagnement : sans prix (inclus), prix fixe (min seul) ou montant choisi par le client entre priceMin et priceMax. */
/** free : true = élément offert (sauce ou accompagnement), false = élément payant. */
export type OptionItem = { id: string; label: string; image?: string; description?: string; priceMin?: number | null; priceMax?: number | null; free?: boolean; requiredForOrder?: boolean; portionFormatsEnabled?: boolean; portionFormats?: PortionFormat[] };
/** Un groupe d'accompagnements (ex. « Sauce », « Viande »). multiple = plusieurs choix possibles ; required = au moins un choix. */
/** role : « variant » = variante du plat (son montant remplace le prix du plat), « sauce », « extra » = viande / poisson / accompagnement. Sans rôle = ancien groupe libre. */
export type OptionRole = "variant" | "sauce" | "extra";
export type OptionGroup = { id: string; label: string; role?: OptionRole; required?: boolean; multiple?: boolean; items: OptionItem[] };
export type OrderOption = { groupId: string; groupLabel: string; itemId: string; label: string; role?: OptionRole; free?: boolean; description?: string | null; image?: string | null; amount?: number };
export type Variant = { id: string; label: string; image?: string; description?: string };
export type Category = { _id: string; name: string; section: Section; order: number; image?: string };
export type MediaItem = { _id: string; url: string; kind: "image" | "video"; placement: string; title?: string; createdAt?: string };
export type OrderVariantDetail = { variantId: string; variantLabel: string; basePrice: number; portionFormats: PortionFormat[] };
export type OrderItem = { variantDetails?: OrderVariantDetail[]; portionFormats?: PortionFormat[]; portionFormat?: PortionFormat | null; portionCount?: number; productId: string; variantId?: string | null; variantLabel?: string | null; options?: OrderOption[]; composedDish?: ComposedDish | null; name: string; section: Section; quantity: number; unitPrice: number; dishAmount?: number; image?: string | null };
export type HistoryEntry = { at: string; by: string; field: string; from?: string; to: string; note?: string };
export type Order = {
  _id: string; reference: string; userId?: string | null; customerName: string; phone: string;
  address: string; city?: string; notes?: string; section: string; items: OrderItem[];
  subtotal?: number; deliveryFee?: number; total: number;
  paymentMethod: "ussd" | "delivery"; operator?: string;
  location?: { latitude: number; longitude: number; accuracy?: number } | null;
  status: string; paymentStatus: string; deliveryStatus?: string;
  history?: HistoryEntry[]; createdAt: string;
};
export type AppUser = {
  id: string; firstName: string; lastName: string; email: string; phone: string;
  role: Role; address?: string; city?: string; avatar?: string;
};