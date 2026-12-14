"use client";

import { useMemo, useState } from "react";
import { useGame } from "@/game/store";
import {
  CATEGORY_KEYS,
  ROOMS,
  SHOP_ITEMS,
  ROOM_BY_ID,
  switchCost,
  variantPrice,
  slotPlaceKey,
  VARIANT_NAME_KEYS,
  type ItemCategory,
  type RoomSlot,
} from "@/game/decor";
import { sfx } from "@/game/audio";
import { BackButton, CoinBadge, GameButton, LockIcon, StarIcon, useT } from "./UiBits";
import { DecorPreview } from "./DecorArt";
import { Modal } from "./Modal";
import { WheelEntryButton, PacksEntryButton } from "./LuckyWheel";
import { ShopScene3D } from "./ShopScene3D";
import { toast } from "./toast";
import { cn } from "@/lib/utils";
import { Backdrop } from "./Backdrop";

/** item id -> the unique slot that hosts it */
const SLOT_FOR_ITEM = new Map<string, string>();
ROOMS.forEach((room) => room.slots.forEach((slot) => SLOT_FOR_ITEM.set(slot.item, slot.id)));
const ROOM_FOR_SLOT = new Map<string, string>();
ROOMS.forEach((room) => room.slots.forEach((slot) => ROOM_FOR_SLOT.set(slot.id, room.id)));
/** slot id -> full slot definition (for exact placement labels) */
const SLOT_BY_ID = new Map<string, RoomSlot>();
ROOMS.forEach((room) => room.slots.forEach((slot) => SLOT_BY_ID.set(slot.id, slot)));

export function ShopScreen() {
  const { t, n } = useT();
  const coins = useGame((s) => s.coins);
  const starBalance = useGame((s) => s.starBalance);
  const decor = useGame((s) => s.decor);
  const unlockedRooms = useGame((s) => s.unlockedRooms);
  const shopContext = useGame((s) => s.shopContext);
  const buyDecor = useGame((s) => s.buyDecor);
  const switchDecor = useGame((s) => s.switchDecor);
  const unlockRoom = useGame((s) => s.unlockRoom);
  const goLevels = useGame((s) => s.goLevels);
  const openRoom = useGame((s) => s.openRoom);
  const goManor = useGame((s) => s.goManor);
  const goMenu = useGame((s) => s.goMenu);
  const openCoinStore = useGame((s) => s.openCoinStore);

  const [cat, setCat] = useState<ItemCategory | "all">(shopContext?.slotId ? (SHOP_ITEMS[ROOMS.flatMap((r) => r.slots).find((sl) => sl.id === shopContext.slotId)!.item].category) : "all");
  const [detail, setDetail] = useState<string | null>(null); // item id
  const [selVariant, setSelVariant] = useState(0);

  const items = useMemo(() => {
    const all = Object.values(SHOP_ITEMS);
    if (cat === "all") return all;
    return all.filter((it) => it.category === cat);
  }, [cat]);

  const contextSlot = shopContext?.slotId ?? null;
  const contextItem = contextSlot ? ROOMS.flatMap((r) => r.slots).find((s) => s.id === contextSlot)?.item : null;

  const goBack = () => {
    if (shopContext) openRoom(shopContext.roomId);
    else goMenu();
  };

  const openDetail = (itemId: string) => {
    const slotId = SLOT_FOR_ITEM.get(itemId)!;
    const owned = decor[slotId];
    setSelVariant(owned ? owned.variant : 0);
    setDetail(itemId);
  };

  const purchase = (itemId: string, variant: number) => {
    const slotId = SLOT_FOR_ITEM.get(itemId)!;
    const roomId = ROOM_FOR_SLOT.get(slotId)!;
    if (!unlockedRooms.includes(roomId)) {
      sfx.error();
      toast(t("room_locked_title"), "error");
      return;
    }
    const owned = decor[slotId];
    const price = variantPrice(itemId, variant);
    if (owned) {
      if (owned.variant === variant) return;
      const cost = switchCost(price);
      if (coins < cost) {
        sfx.error();
        toast(t("coins_insufficient_generic"), "error");
        return;
      }
      if (switchDecor(slotId, itemId, variant)) {
        sfx.buy();
        toast(t("switch_ok"), "success");
        setDetail(null);
        openRoom(roomId);
      }
    } else {
      if (coins < price) {
        sfx.error();
        toast(t("coins_insufficient_generic"), "error");
        return;
      }
      if (buyDecor(slotId, itemId, variant)) {
        sfx.buy();
        setTimeout(() => sfx.place(), 220);
        toast(t("purchase_ok"), "success");
        setDetail(null);
        openRoom(roomId);
      }
    }
  };

  return (
    <div className="scene-root flex min-h-dvh flex-col px-4 pb-8 pt-4">
      <Backdrop />
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BackButton onClick={goBack} label={t("back")} />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-black text-stone-800">{t("shop")}</h1>
            {contextItem && (
              <p className="truncate text-[11px] font-bold text-orange-600">
                {t("equip_from_room")}: {t("item_" + contextItem)}
              </p>
            )}
          </div>
        </div>
        <CoinBadge value={coins} onClick={() => openCoinStore()} />
      </header>
      <p className="mt-1 text-center text-[11px] font-bold text-stone-500">{t("price_change_note")}</p>

      {/* 3D market kiosk hero */}
      <div className="relative mx-auto mt-2 h-32 max-h-40 min-h-24 w-full max-w-md overflow-hidden rounded-[22px] border-4 border-white/80 shadow-[0_10px_26px_rgba(120,70,20,0.22)]">
        <ShopScene3D className="absolute inset-0" />
        <span className="pointer-events-none absolute start-2 top-2 rounded-full border border-white/70 bg-white/80 px-2 py-0.5 text-[10px] font-black text-stone-500 shadow-sm">
          3D
        </span>
      </div>

      {/* coin bank entries */}
      <div className="mx-auto mt-3 flex w-full max-w-md gap-3">
        <WheelEntryButton onOpen={() => openCoinStore("wheel")} />
        <PacksEntryButton onOpen={() => openCoinStore("packs")} />
      </div>

      {/* category tabs */}
      <div className="mx-auto mt-3 flex w-full max-w-md gap-1.5 overflow-x-auto pb-1">
        <CatTab active={cat === "all"} label={t("shop_filter_all")} onClick={() => setCat("all")} />
        {CATEGORY_KEYS.map((k) => (
          <CatTab key={k} active={cat === k} label={t(k)} onClick={() => setCat(k)} />
        ))}
      </div>

      {/* items */}
      <div className="mx-auto mt-3 grid w-full max-w-md grid-cols-2 gap-3">
        {items.map((it) => {
          const slotId = SLOT_FOR_ITEM.get(it.id)!;
          const roomId = ROOM_FOR_SLOT.get(slotId)!;
          const roomDef = ROOM_BY_ID.get(roomId)!;
          const slot = SLOT_BY_ID.get(slotId)!;
          const locked = !unlockedRooms.includes(roomId);
          const owned = decor[slotId];
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                sfx.tap();
                openDetail(it.id);
              }}
              className={cn(
                "shop-card-3d relative flex flex-col items-center rounded-3xl border bg-white p-2.5 text-center shadow-[0_2px_10px_rgba(120,80,30,0.08)]",
                owned ? "border-emerald-200" : "border-amber-100",
                locked && "border-stone-200",
                contextItem === it.id && "ring-2 ring-orange-400",
              )}
            >
              {locked && (
                <span className="absolute end-2 top-2 rounded-full bg-stone-300 p-1">
                  <LockIcon className="size-3.5" />
                </span>
              )}
              <DecorPreview item={it.id} variant={owned ? owned.variant : 0} className="h-24 w-full" />
              <span className="mt-1 line-clamp-1 text-sm font-black text-stone-700">{t("item_" + it.id)}</span>
              {/* exactly where this item is installed — answers "what goes where" */}
              <span className="mt-0.5 line-clamp-1 text-[10px] font-bold text-stone-400">
                {t(roomDef.nameKey)} · {t(slotPlaceKey(slot))}
              </span>
              {locked ? (
                <span className="mt-0.5 flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-black text-stone-600">
                  <StarIcon className="size-3" filled />
                  {n(roomDef.unlockStars)} · {t("room_locked_title")}
                </span>
              ) : owned ? (
                <span className="mt-0.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-600">
                  {t("owned")}
                </span>
              ) : (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-gradient-to-b from-amber-400 to-orange-400 px-3 py-1 text-[11px] font-black text-white shadow-[0_2px_6px_rgba(234,130,20,0.35)]">
                  <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden>
                    <circle cx="12" cy="12" r="9" fill="#ffffff" opacity="0.9" />
                  </svg>
                  {t("buy")}: {n(it.prices[0])}+
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* detail dialog */}
      <Modal open={detail !== null} onClose={() => setDetail(null)} ariaLabel={t("select_model")}>
        {detail && (() => {
          const item = SHOP_ITEMS[detail];
          const slotId = SLOT_FOR_ITEM.get(detail)!;
          const roomId = ROOM_FOR_SLOT.get(slotId)!;
          const roomDef = ROOM_BY_ID.get(roomId)!;
          const slot = SLOT_BY_ID.get(slotId)!;
          const locked = !unlockedRooms.includes(roomId);
          const owned = decor[slotId];
          const price = variantPrice(detail, selVariant);
          const isSwitch = !!owned && owned.variant !== selVariant;
          const cost = isSwitch ? switchCost(price) : price;
          const missingStars = Math.max(0, roomDef.unlockStars - starBalance);
          const unlockNow = () => {
            if (unlockRoom(roomId)) {
              sfx.unlock();
              toast(t("room_unlocked_toast"), "success");
            } else {
              sfx.error();
              toast(t("not_enough_stars"), "error");
            }
          };
          return (
            <div>
              <h2 className="text-center text-lg font-black text-stone-800">{t("item_" + detail)}</h2>
              <p className="mt-0.5 text-center text-[11px] font-bold text-stone-500">
                {t(roomDef.nameKey)} · {t(VARIANT_NAME_KEYS[selVariant])}
              </p>
              {/* exactly where it will be installed after purchase */}
              <p className="mt-1 flex items-center justify-center gap-1 text-center text-[11px] font-black text-emerald-700">
                <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1116 0z" />
                  <circle cx="12" cy="10" r="2.6" />
                </svg>
                {t("shop_placement")}: {t(slotPlaceKey(slot))}
              </p>
              <div className="pedestal-3d mx-auto mt-2 h-36 w-40 rounded-2xl bg-gradient-to-b from-amber-50 to-amber-100 p-1 shadow-inner">
                <DecorPreview item={detail} variant={selVariant} className="h-full w-full" />
              </div>
              <p className="mt-1.5 text-center text-[11px] font-bold text-stone-500">{t("preview_hint")}</p>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {item.prices.map((p, v) => {
                  const mine = owned && owned.variant === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        sfx.select();
                        setSelVariant(v);
                      }}
                      className={cn(
                        "flex flex-col items-center rounded-2xl border-2 bg-white p-1.5 text-center transition-all duration-150 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-[0_6px_14px_rgba(120,80,30,0.14)] active:scale-95",
                        selVariant === v ? "border-orange-400 bg-orange-50" : "border-stone-200",
                      )}
                    >
                      <DecorPreview item={detail} variant={v} className="h-14 w-full" />
                      <span className="mt-0.5 text-[10px] font-black text-stone-600">{t(VARIANT_NAME_KEYS[v])}</span>
                      <span className="text-[10px] font-bold text-amber-700 tabular-nums">{mine ? t("equipped") : n(p)}</span>
                    </button>
                  );
                })}
              </div>

              {locked ? (
                <div className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-center">
                  <p className="flex items-center justify-center gap-1.5 text-xs font-black text-stone-700">
                    <LockIcon className="size-4 shrink-0" />
                    {t("room_locked_title")}
                  </p>
                  <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] font-bold leading-5 text-amber-700">
                    <StarIcon className="size-3.5 shrink-0" filled />
                    {t("locked_needs_before")} {n(roomDef.unlockStars)} {t("stars")} {t("locked_needs_after")}
                    {missingStars > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 tabular-nums">
                        +{n(missingStars)}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-stone-500 tabular-nums">
                    {t("your_star_count")}: {n(starBalance)}
                  </p>
                  <p className="mt-1 text-[10px] font-bold leading-4 text-stone-400">{t("unlock_free_note")}</p>
                  <div className="mt-2.5">
                    {missingStars <= 0 ? (
                      <GameButton className="w-full" onClick={unlockNow}>
                        {t("unlock_now")}
                      </GameButton>
                    ) : (
                      <GameButton variant="secondary" className="w-full" onClick={goLevels}>
                        {t("earn_stars_go")}
                      </GameButton>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={!!owned && owned.variant === selVariant}
                    onClick={() => purchase(detail, selVariant)}
                    className={cn(
                      "btn-shine flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-black text-white shadow-[0_4px_0_rgba(0,0,0,0.18)] transition-all duration-150 hover:scale-[1.02] hover:brightness-105 active:translate-y-[3px] active:scale-[0.98] active:shadow-none disabled:opacity-50 disabled:hover:scale-100",
                      isSwitch ? "bg-gradient-to-b from-sky-500 to-teal-500" : "bg-gradient-to-b from-amber-400 via-orange-400 to-orange-500",
                    )}
                  >
                    {isSwitch ? t("switch_item") : t("buy")}
                    <span className="flex items-center gap-1 rounded-full bg-black/20 px-2 py-0.5 text-sm">
                      <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
                        <circle cx="12" cy="12" r="9" fill="#F5B301" stroke="#B45309" strokeWidth="1.5" />
                      </svg>
                      {n(cost)}
                    </span>
                  </button>
                </div>
              )}
              {owned && owned.variant !== selVariant && (
                <p className="mt-1.5 text-center text-[11px] font-bold text-stone-500">
                  {t("switch_cost")}: {n(switchCost(price))} — {t("price_change_note")}
                </p>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

function CatTab({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        sfx.tap();
        onClick();
      }}
      className={cn(
        "min-h-9 shrink-0 rounded-full px-3.5 text-sm font-black transition-all duration-150 active:scale-95",
        active
          ? "bg-gradient-to-b from-amber-400 to-orange-500 text-white shadow-[0_3px_10px_rgba(234,130,20,0.35)]"
          : "border border-stone-200 bg-white/90 text-stone-500 hover:border-amber-300 hover:text-amber-700",
      )}
    >
      {label}
    </button>
  );
}
