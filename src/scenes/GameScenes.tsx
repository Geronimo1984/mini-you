import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Sheet } from "../hud/Hud";
import { Hints, Pad, type PadKey } from "../hud/Pad";
import { sfx } from "../hud/sfx";
import { GIFTS } from "../lib/gifts";
import { dayKey } from "../lib/date";
import { gx } from "../lib/gender";
import { guessMacro } from "../lib/nutrition";
import { dayLog } from "../lib/pet";
import { STICKERS } from "../lib/stickers";
import { dayOf, uid, useStore } from "../lib/store";
import type { Macro } from "../lib/types";
import { AddLine, Muted } from "../panels/common";
import { ShelfPanel } from "../panels/SmallPanels";
import { Hit, Stage, Text } from "./Stage";
import { setPills } from "./rooms/pillsBus";
import { PLAY_ZONES, playGo, playNow } from "./rooms/decorBus";
import { roomBus, roomKey } from "./rooms/roomBus";
import { COINS_DEBUG, cozyLvl, forgetDevBought } from "../lib/game";
import { setFridge } from "./rooms/fridgeBus";
import {
  browseNow,
  outsideNow,
  storeNav,
  type Browse,
  type Nav,
} from "./rooms/storeBus";
import { t } from "../lib/i18n";
import { append, MicButton } from "../ui/Dictate";

export interface SceneProps {
  back: () => void;
  say: (text: string) => void;
}

/** Нижняя строка подсказок, как на консоли. */
export function Bar({
  items,
}: {
  items: [PadKey, ReactNode, (() => void)?][];
}) {
  return (
    <div
      className="ps2-bottom fixed inset-x-0 bottom-0 z-20 px-3 pt-6"
      style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom))" }}
    >
      <Hints items={items} />
    </div>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// three.js грузится отдельным чанком, только когда открыт холодильник
const Pack3D = lazy(() => import("./Pack3D"));

/** Да / Нет слева, как в оригинальных роликах. */
function YesNo({
  x,
  y,
  sel,
  onYes,
  onNo,
  size = 4.6,
}: {
  x: number;
  y: number;
  sel: 0 | 1;
  onYes: () => void;
  onNo: () => void;
  size?: number;
}) {
  return (
    <div
      className="ps absolute leading-[1.15]"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        fontSize: `calc(var(--bh) * ${size / 100})`,
      }}
    >
      <button className={`ps-choice ${sel === 0 ? "on" : ""}`} onClick={onYes}>
        {t("Да")}
      </button>
      <button className={`ps-choice ${sel === 1 ? "on" : ""}`} onClick={onNo}>
        {t("Нет")}
      </button>
    </div>
  );
}

function useCycle(n: number) {
  const [i, setI] = useState(0);
  const idx = n ? ((i % n) + n) % n : 0;
  return [idx, (d: number) => (sfx.move(), setI(i + d))] as const;
}

/* ---------- Холодильник: кормление ---------- */
export function EatScene({
  back,
  say,
  onEat,
  go,
}: SceneProps & {
  onEat: (name: string, m: Macro, shopId?: string) => void;
  go: (s: "store" | "micro") => void;
}) {
  const { state } = useStore();
  const items = state.shop.filter((i) => i.status === "fridge");
  // продукт выбирается только нажатием на его мини-версию в холодильнике; до этого крупной пачки нет
  const [sel, setSel] = useState<number | null>(null);
  const i =
    sel === null ? 0 : ((sel % items.length) + items.length) % items.length;
  const shift = (d: number) => (sfx.move(), setSel(i + d));
  const item = sel === null ? undefined : items[i];
  const names = items.map((x) => x.name).join("\n");
  useEffect(() => setFridge(names ? names.split("\n") : []), [names]);
  useEffect(() => {
    const on = (e: Event) => (
      sfx.select(),
      setSel((e as CustomEvent<number>).detail)
    );
    window.addEventListener("fridge-pick", on);
    return () => window.removeEventListener("fridge-pick", on);
  }, []);
  const eat = () => {
    if (!item) return;
    sfx.select();
    onEat(item.name, item, item.id);
    say(t("Ням! {0} — то, что нужно.", item.name));
    back();
  };
  return (
    <Stage
      id="eat"
      ui={
        <Bar
          items={
            item
              ? [
                  ["x", t("Съесть"), eat],
                  ["sq", t("Своё"), () => go("micro")],
                  ["o", t("Назад"), () => setSel(null)],
                ]
              : [
                  ["tri", t("В магазин"), () => go("store")],
                  ["sq", t("Своё"), () => go("micro")],
                  ["o", t("Назад"), back],
                ]
          }
        />
      }
    >
      {item && (
        <Suspense fallback={null}>
          <Pack3D itemKey={item.id} name={item.name} />
        </Suspense>
      )}
      <Text x={0} y={9.4} w={100} size={2.7} center>
        {item ? (
          <>
            {t("Нажми")}{" "}
            <span className="inline-block align-[-0.15em]">
              <Pad k="x" size={17} />
            </span>
            {t(", чтобы выбрать.")}
          </>
        ) : items.length ? (
          t("Нажми на продукт в холодильнике.")
        ) : (
          t("Холодильник пуст.")
        )}
      </Text>
      {item && items.length > 1 && (
        <>
          <Hit
            r={{ x: 0, y: 33, w: 22, h: 25 }}
            onClick={() => shift(-1)}
            label={t("Предыдущий")}
          />
          <Hit
            r={{ x: 78, y: 33, w: 22, h: 25 }}
            onClick={() => shift(1)}
            label={t("Следующий")}
          />
        </>
      )}
      <Text x={19} y={72} w={74} size={4.3}>
        {item ? (
          <>
            {t("Это")} <span className="g">{lower(item.name)}</span>.<br />
            {t("Хочешь съесть?")}
          </>
        ) : items.length ? null : (
          <span style={{ fontSize: "0.75em" }}>
            {t("Купи что-нибудь по списку — и оно появится здесь.")}
          </span>
        )}
      </Text>
      {item && (
        <Text x={19} y={83.6} size={2.3}>
          ≈ {item.kcal} {t("ккал")} · {i + 1}/{items.length}
        </Text>
      )}
    </Stage>
  );
}

/* ---------- Микроволновка: съесть своё ---------- */
export function MicroScene({
  back,
  say,
  onEat,
}: SceneProps & { onEat: (name: string, m: Macro) => void }) {
  const [v, setV] = useState("");
  const g = guessMacro(v);
  // своё сначала греется в 3D-микроволновке (kitchen.ts): записываем сразу, а «съели» — когда звякнет;
  // нажали ещё раз — не ждём
  const [hot, setHot] = useState("");
  const finish = () => {
    say(t("Разогрели и съели: {0}. Вкусно!", lower(hot)));
    back();
  };
  const eat = () => {
    if (hot) return finish();
    const name = v.trim();
    if (!name) return;
    sfx.select();
    onEat(name, g);
    if (roomBus.shown !== roomKey("kitchenMicro")) {
      // комната ещё не показалась — греть негде
      say(t("Разогрели и съели: {0}. Вкусно!", lower(name)));
      return back();
    }
    setHot(name);
    window.dispatchEvent(new Event("micro-heat"));
  };
  useEffect(() => {
    if (!hot) return;
    window.addEventListener("micro-done", finish);
    return () => window.removeEventListener("micro-done", finish);
  });
  return (
    <Stage
      id="micro"
      ui={
        <>
          <div
            className="fixed inset-x-0 z-[21] px-4" // выше полосы подсказок: её прозрачный верх накрывал низ поля и микрофона
           
            style={{ bottom: "calc(64px + env(safe-area-inset-bottom))" }}
          >
            {hot && (
              <div className="ps text-center text-[15px]">
                {t("Ещё греется… Скоро будет готово!")}
              </div>
            )}
            <form
              hidden={!!hot}
              onSubmit={(e) => {
                e.preventDefault();
                eat();
              }}
            >
              <div className="flex gap-2">
                <input
                  className="ps-input min-w-0 flex-1 text-[17px]"
                  placeholder={t("Что разогреваем? Пельмени, суп…")}
                  value={v}
                  onChange={(e) => setV(e.target.value)}
                />
                <MicButton onText={(s, was) => setV(append(s, was))} />
              </div>
            </form>
            {v.trim() && !hot && (
              <div className="ps mt-1 text-[15px]">
                ≈ {g.kcal} {t("ккал")} · {t("Б")} {g.p} · {t("Ж")} {g.f} ·{" "}
                {t("У")} {g.c} {g.known ? "" : t("(примерно)")}
              </div>
            )}
          </div>
          <Bar
            items={[
              ["x", hot ? t("Не ждать") : t("Разогреть"), eat],
              ["o", t("Назад"), back],
            ]}
          />
        </>
      }
    />
  );
}

/* ---------- Магазин: список покупок ---------- */
export function StoreScene({ back, say }: SceneProps) {
  const { state, update } = useStore();
  const list = state.shop.filter((i) => i.status === "buy");
  const [i, shift] = useCycle(list.length);
  const [sel, setSel] = useState<0 | 1>(0);
  const [adding, setAdding] = useState(list.length === 0);
  const item = list[i];
  const g = (t: string) => gx(t, state.look?.gender);

  // у полки в 3D-магазине — меню товара как в холодильнике (сцена сообщает, что выбрано)
  const [b, setB] = useState<Browse | null>(browseNow.b);
  const [out, setOut] = useState(outsideNow.on); // камера у витрины смотрит на улицу
  useEffect(() => {
    const on = () => {
      setB(browseNow.b);
      setOut(outsideNow.on);
      if (browseNow.b || outsideNow.on) setAdding(false);
    };
    window.addEventListener("store-browse", on);
    return () => window.removeEventListener("store-browse", on);
  }, []);
  const toList = () => {
    if (!b) return;
    sfx.select();
    const name = b.name;
    if (!state.shop.some((x) => x.status === "buy" && x.name === name))
      update((d) => {
        const m = guessMacro(name);
        d.shop.push({
          id: uid(),
          name,
          status: "buy",
          kcal: m.kcal,
          p: m.p,
          f: m.f,
          c: m.c,
        });
      });
    say(t("{0} — в списке покупок.", name));
  };
  const arrow = (label: string, nav: Nav, style: React.CSSProperties) => (
    <button
      className="ps-panel absolute z-10 flex h-11 w-11 items-center justify-center rounded-full text-[20px]"
      style={style}
      onClick={() => (sfx.move(), storeNav(nav))}
      aria-label={label}
    >
      {label}
    </button>
  );
  const yes = () => {
    if (!item) return;
    sfx.select();
    update((d) => {
      const x = d.shop.find((y) => y.id === item.id);
      if (x) x.status = "fridge";
    });
    say(g(t("Купил{|а}: {0}. Уже в холодильнике!", lower(item.name))));
  };
  const no = () => {
    setSel(1);
    shift(1);
    setTimeout(() => setSel(0), 300);
  };

  return (
    <Stage
      id="store"
      ui={
        <>
          {out ? (
            <Bar items={[["o", t("Назад"), () => storeNav("back")]]} />
          ) : b ? (
            <Bar
              items={[
                ["x", t("В список"), toList],
                ["sq", t("Покрутить"), () => storeNav("take")],
                ["o", t("Назад"), () => storeNav("back")],
              ]}
            />
          ) : (
            <Bar
              items={[
                ...(item
                  ? ([["x", g(t("Купил{|а}")), yes]] as [
                      PadKey,
                      string,
                      () => void,
                    ][])
                  : []),
                ["tri", t("Добавить"), () => setAdding(true)],
                ["o", t("Назад"), back],
              ]}
            />
          )}
          {b && !b.held && (
            <>
              {b.i > 0 && arrow("◀", "left", { left: 10, top: "42%" })}
              {b.i < b.n - 1 && arrow("▶", "right", { right: 10, top: "42%" })}
              {b.row < b.rows - 1 &&
                arrow("▲", "up", { right: 10, top: "30%" })}
              {b.row > 0 && arrow("▼", "down", { right: 10, top: "54%" })}
            </>
          )}
          {adding && (
            <Sheet title={t("Список покупок")} onClose={() => setAdding(false)}>
              <AddLine
                placeholder={t("Гречка, яблоки, творог…")}
                onAdd={(name) =>
                  update((d) => {
                    const m = guessMacro(name);
                    d.shop.push({
                      id: uid(),
                      name,
                      status: "buy",
                      kcal: m.kcal,
                      p: m.p,
                      f: m.f,
                      c: m.c,
                    });
                  })
                }
              />
              <div className="mt-3 flex flex-col gap-1">
                {list.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between rounded-xl bg-white/[.06] px-3 py-2 ring-1 ring-[#2a4a9a]"
                  >
                    <span className="font-bold">{it.name}</span>
                    <button
                      className="text-[13px] text-[#b8c8ff]"
                      onClick={() =>
                        update(
                          (d) =>
                            void (d.shop = d.shop.filter(
                              (x) => x.id !== it.id,
                            )),
                        )
                      }
                    >
                      {t("убрать")}
                    </button>
                  </div>
                ))}
                {list.length === 0 && (
                  <Muted>{t("Пока пусто. Добавь, что нужно купить.")}</Muted>
                )}
              </div>
            </Sheet>
          )}
        </>
      }
    >
      {b && (
        <>
          <Text x={0} y={9.4} w={100} size={2.7} center>
            {b.held
              ? t("Крути пальцем. ✕ — в список покупок.")
              : t("Нажми на пачку — взять в руки. Стрелки — по полкам.")}
          </Text>
          <Text x={12.5} y={69} w={82} size={3.3}>
            {t("Это")} <span className="g">{b.name}</span>.<br />
            {t("Добавить в список?")}
          </Text>
          <Text x={12.5} y={80} size={2.3}>
            {t("Полка {0}/{1} · {2}/{3}", b.rows - b.row, b.rows, b.i + 1, b.n)}
          </Text>
        </>
      )}
      {!b && !out && item && (
        <YesNo x={14.5} y={54.2} sel={sel} onYes={yes} onNo={no} size={3.2} />
      )}
      {!b && !out && (
        <Text x={12.5} y={69} w={82} size={3.3}>
          {item ? (
            <>
              {t("Это")} <span className="g">{lower(item.name)}</span>
              {t(". В списке.")}
              <br />
              {g(t("Отметить купленным?"))}
            </>
          ) : (
            <>
              {t("Список покупок пуст.")}
              <br />
              {t("Что купить?")}
            </>
          )}
        </Text>
      )}
    </Stage>
  );
}

/* ---------- Кулер-холодильник: вода ---------- */
export function WaterScene({ back, say }: SceneProps) {
  const { state, update } = useStore();
  const today = dayKey();
  const n = dayLog(state, today).water;
  const goal = state.settings.waterGoal;
  const [sel, setSel] = useState<0 | 1>(0);
  const g = (t: string) => gx(t, state.look?.gender);
  const drink = () => {
    sfx.select();
    update((d) => void (dayOf(d, today).water += 1));
    say(
      n + 1 >= goal
        ? g(t("Норма воды! {0} из {1}. Я в{есь|ся} свеж{ий|ая}.", n + 1, goal))
        : t("Глоть-глоть! Стакан {0} из {1}.", n + 1, goal),
    );
    back();
  };
  return (
    <Stage
      id="water"
      ui={
        <Bar
          items={[
            ["x", t("Выпить"), drink],
            ["o", t("Назад"), back],
          ]}
        />
      }
    >
      <YesNo
        x={12}
        y={59.3}
        sel={sel}
        onYes={drink}
        onNo={() => (setSel(1), back())}
        size={3.7}
      />
      <Text x={12} y={73.6} w={84} size={4.2}>
        {t("Это")} <span className="g">{t("стакан воды")}</span>.
        <br />
        {t("Хочешь выпить?")}
      </Text>
      <Text x={12} y={84.6} size={2.3}>
        {t("Сегодня")} {n} {t("из")} {goal}
      </Text>
    </Stage>
  );
}

/* ---------- Инвентарь: аптечка ---------- */
export function PillsScene({ back, say }: SceneProps) {
  const { state, update } = useStore();
  const pills = state.settings.pills;
  const [i, shift] = useCycle(pills.length);
  const [adding, setAdding] = useState(false);
  const today = dayKey();
  const taken = dayLog(state, today).pills;
  const p = pills[i];
  const done = p ? taken.includes(p) : false;
  useEffect(
    () => setPills(i, pills.length, !!p && !done),
    [i, pills.length, p, done],
  ); // барабан в 3D поворачивается к выбранному; ✕ — если не принято
  useEffect(() => {
    const on = (e: Event) => shift((e as CustomEvent<1 | -1>).detail);
    window.addEventListener("pills-shift", on);
    return () => window.removeEventListener("pills-shift", on);
  }, [shift]);
  const take = () => {
    if (!p || done) return;
    sfx.select();
    update((d) => {
      const l = dayOf(d, today);
      l.pills = [...l.pills, p];
    });
    say(t("{0} — принято. Спасибо, что заботишься о нас.", p));
  };
  // двойной тап по баночке на барабане — принять
  useEffect(() => {
    window.addEventListener("pills-take", take);
    return () => window.removeEventListener("pills-take", take);
  });
  return (
    <Stage
      id="pills"
      ui={
        <>
          <Bar
            items={[
              ...(p && !done
                ? ([["x", t("Принять"), take]] as [
                    PadKey,
                    string,
                    () => void,
                  ][])
                : []),
              ["tri", t("Добавить"), () => setAdding(true)],
              ["o", t("Назад"), back],
            ]}
          />
          {adding && (
            <Sheet title={t("Аптечка")} onClose={() => setAdding(false)}>
              <AddLine
                placeholder={t("Витамин D, омега-3…")}
                onAdd={(x) =>
                  update(
                    (d) =>
                      void (d.settings.pills = [
                        ...new Set([...d.settings.pills, x]),
                      ]),
                  )
                }
              />
              <div className="mt-3 flex flex-col gap-1">
                {pills.map((x) => (
                  <div
                    key={x}
                    className="flex items-center justify-between rounded-xl bg-white/[.06] px-3 py-2 ring-1 ring-[#2a4a9a]"
                  >
                    <span className="font-bold">{x}</span>
                    <button
                      className="text-[13px] text-[#b8c8ff]"
                      onClick={() =>
                        update(
                          (d) =>
                            void (d.settings.pills = d.settings.pills.filter(
                              (y) => y !== x,
                            )),
                        )
                      }
                    >
                      {t("убрать")}
                    </button>
                  </div>
                ))}
              </div>
            </Sheet>
          )}
        </>
      }
    >
      {/* «Принять», «Добавить» и «Назад» — в нижней строке; принять можно и двойным тапом по баночке с ✕ */}
      {pills.length > 1 && (
        <>
          <Hit
            r={{ x: 0, y: 38, w: 22, h: 16 }}
            onClick={() => shift(-1)}
            label={t("Предыдущее")}
          />
          <Hit
            r={{ x: 78, y: 38, w: 22, h: 16 }}
            onClick={() => shift(1)}
            label={t("Следующее")}
          />
        </>
      )}
      <div
        className="inv-desc absolute px-[3.5%] py-[2.5%] text-[min(3.2vw,14px)] leading-snug"
        style={{ left: "14.2%", top: "66.2%", width: "72.8%", height: "14.6%" }}
      >
        {p ? (
          <>
            <div className="mb-1 text-[1.05em]">{p}</div>
            {done
              ? t("Сегодня уже принято. Мини-ты спокоен за тебя.")
              : t("Принимать каждый день. Сегодня ещё не принято.")}
            {pills.length > 1 && (
              <span className="opacity-70">
                {" "}
                ({i + 1}/{pills.length})
              </span>
            )}
          </>
        ) : (
          <>
            <div className="mb-1">{t("Аптечка пуста")}</div>
            {t("Нажми △ и добавь, что принимаешь каждый день.")}
          </>
        )}
      </div>
    </Stage>
  );
}

/* ---------- Игровая: вещи из магазина ---------- */
// торговый центр от первого лица: стрелки — к соседней зоне (камера перелетает), свайп — осмотреться;
// закрытая зона видна с замком и уровнем уюта, на котором откроется
export function PlayScene({ back }: SceneProps) {
  const { state, update } = useStore();
  // разработка: купленное с бесконечными монетами при каждом заходе снова закрыто — покупку можно смотреть заново
  useEffect(() => {
    if (COINS_DEBUG && state.game?.devBought?.length) update((d) => forgetDevBought(d.game));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lvl = cozyLvl(state.game);
  // каждый заход — с начала, из центра торгового центра (атриум), а не из зоны, где ушли в прошлый раз
  const [i, setI] = useState(() => ((playNow.i = 0), 0));
  useEffect(() => {
    window.dispatchEvent(new Event("play-go")); // комната могла остаться собранной с прошлого захода — к атриуму
    const on = () => setI(playNow.i); // перешли нажатием на стрелку в самой комнате
    window.addEventListener("play-go", on);
    return () => window.removeEventListener("play-go", on);
  }, []);
  // подсказка, как ходить: первые три захода, сама гаснет
  const [hint, setHint] = useState(() => {
    try {
      const n = Number(localStorage.getItem("mini-ty:play-hint") ?? 0);
      localStorage.setItem("mini-ty:play-hint", String(n + 1));
      return n < 3;
    } catch {
      return false;
    }
  });
  // гаснет через 7 с после того, как комната показалась (загрузка может идти дольше)
  useEffect(() => {
    if (!hint) return;
    let id = 0;
    const start = () => (
      clearTimeout(id),
      (id = window.setTimeout(() => setHint(false), 7000))
    );
    if (roomBus.shown === "play") start();
    window.addEventListener("room-shown", start);
    return () => (
      clearTimeout(id),
      window.removeEventListener("room-shown", start)
    );
  }, [hint]);
  // переход между зонами — перелёт камеры (комната ведёт её дугой через проход); пока летим, новые нажатия не ловим
  const busy = useRef(false);
  const goTo = (n: number) => {
    const z = PLAY_ZONES[n];
    if (!z || busy.current || n === playNow.i) return;
    if (z.lvl > lvl) return void sfx.back();
    sfx.move();
    busy.current = true;
    setI(n);
    playGo(n);
    setTimeout(() => (busy.current = false), 2000); // перелёт через проходы витрин — дольше обычного
  };
  const step = (d: number) => goTo(i + d);
  useEffect(() => {
    const on = (e: Event) => goTo((e as CustomEvent<number>).detail); // стрелка на полу в самой комнате
    window.addEventListener("play-want", on);
    return () => window.removeEventListener("play-want", on);
  });
  const side = (d: number) => {
    const z = PLAY_ZONES[i + d];
    if (!z) return <span className="w-[38%]" />;
    const locked = z.lvl > lvl;
    return (
      <button
        className={`flex min-h-[44px] w-[38%] items-center gap-1.5 text-[13px] active:opacity-60 ${d < 0 ? "justify-start" : "justify-end"} ${locked ? "opacity-50" : ""}`}
        onClick={() => step(d)}
      >
        {d < 0 && <span className="text-[18px]">◀</span>}
        <span className="leading-tight">
          {locked ? "🔒 " : ""}
          {t(z.title)}
          {locked && (
            <span className="block text-[11px] text-[#9aa6c8]">
              {z.lvl >= 99 ? t("скоро") : t("уют {0}", z.lvl)}
            </span>
          )}
        </span>
        {d > 0 && <span className="text-[18px]">▶</span>}
      </button>
    );
  };
  return (
    <Stage
      id="play"
      ui={
        <>
          {hint && (
            <div
              className="sheet-in fixed inset-x-0 z-20 flex justify-center px-6"
              style={{ bottom: "calc(128px + env(safe-area-inset-bottom))" }}
            >
              <div
                className="ps-panel px-3 py-1.5 text-center text-[13px] leading-snug"
                onClick={() => setHint(false)}
              >
                {t("◀ ▶ или стрелки на полу — идти")}
                <br />
                {t("Проведи пальцем — осмотреться")}
              </div>
            </div>
          )}
          {/* над нижней строкой подсказок (её прозрачный верхний отступ перекрывал низ стрелок — нажатия пропадали) */}
          <div
            className="pointer-events-none fixed inset-x-0 z-[25] flex justify-center px-3"
            style={{ bottom: "calc(70px + env(safe-area-inset-bottom))" }}
          >
            <div className="ps-panel pointer-events-auto flex w-full max-w-[420px] items-center justify-between px-3">
              {side(-1)}
              <span className="text-center text-[14px] tracking-wide text-[#bfd4ff]">
                {t(PLAY_ZONES[i].title)}
              </span>
              {side(1)}
            </div>
          </div>
          <Bar
            items={[
              [
                "tri",
                t("Вещи для комнаты"),
                () => (
                  sfx.select(),
                  window.dispatchEvent(new Event("open-shop"))
                ),
              ],
              ["o", t("Назад"), back],
            ]}
          />
        </>
      }
    />
  );
}

/* ---------- Подарок: трофеи ---------- */
export function TrophyScene({ back }: SceneProps) {
  const { state } = useStore();
  const g = (t: string) => gx(t, state.look?.gender);
  const got = STICKERS.filter((s) => state.stickers[s.id]).sort(
    (a, b) => state.stickers[b.id] - state.stickers[a.id],
  );
  const [all, setAll] = useState(false);
  // что сейчас в руках в комнате трофеев (rooms/trophy.ts сообщает): подпись под подарком
  const [held, setHeld] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setHeld((e as CustomEvent<string>).detail);
    window.addEventListener("gift-held", on);
    return () => window.removeEventListener("gift-held", on);
  }, []);
  // рассматриваем подарки на полке (rooms/trophy.ts): какой и сколько всего — для стрелок ◀ ▶ и подписи
  const [browse, setBrowse] = useState<{
    id: string;
    i: number;
    n: number;
  } | null>(null);
  useEffect(() => {
    const on = (e: Event) =>
      setBrowse(
        (e as CustomEvent<{ id: string; i: number; n: number } | null>).detail,
      );
    window.addEventListener("gift-browse", on);
    return () => window.removeEventListener("gift-browse", on);
  }, []);
  const step = (d: number) => (
    sfx.move(),
    window.dispatchEvent(new CustomEvent("gift-step", { detail: d }))
  );
  const hero = state.look?.name || t("Мини-ты");
  const giftTitle = GIFTS.find((x) => x.id === held)?.title;
  return (
    <Stage
      id="trophy"
      ui={
        <>
          {browse && (
            // полка подарков: стрелки по бокам, как в других комнатах; название и номер — внизу
            <>
              <div
                className="pointer-events-none fixed inset-x-0 z-30"
                style={{ top: "38%", height: "120px" }}
              >
                <button
                  className="drum-arrow pointer-events-auto left-1"
                  onClick={() => step(-1)}
                  aria-label={t("Предыдущий")}
                >
                  ◀
                </button>
                <button
                  className="drum-arrow pointer-events-auto right-1"
                  onClick={() => step(1)}
                  aria-label={t("Следующий")}
                >
                  ▶
                </button>
              </div>
              <div
                className="fixed inset-x-0 z-30 flex justify-center px-3"
                style={{ bottom: "calc(64px + env(safe-area-inset-bottom))" }}
              >
                <div className="ps-panel px-4 py-2 text-center">
                  <div className="ps-title text-[17px]">
                    {GIFTS.find((x) => x.id === browse.id)?.title}
                  </div>
                  <div className="text-[11px] text-[#7a8ac8]">
                    {browse.i + 1}/{browse.n}
                  </div>
                </div>
              </div>
              <Bar
                items={[
                  [
                    "o",
                    t("Назад"),
                    () => (
                      sfx.back(),
                      window.dispatchEvent(new Event("room-unfocus"))
                    ),
                  ],
                ]}
              />
            </>
          )}
          {!browse && (
            <Bar
              items={[
                ...(held === "polystation"
                  ? [
                      [
                        "x",
                        t("Играть"),
                        () => (
                          sfx.select(),
                          window.dispatchEvent(new Event("open-games"))
                        ),
                      ] as [PadKey, string, () => void],
                    ]
                  : []),
                [
                  "tri",
                  t("Все ({0}/{1})", got.length, STICKERS.length),
                  () => setAll(true),
                ],
                // дела на сегодня — здесь, а не в меню у подарка (его больше нет: над подарком мигает кнопка ✕)
                [
                  "sq",
                  t("Дела на сегодня"),
                  () =>
                    window.dispatchEvent(
                      new CustomEvent("room-action", {
                        detail: { label: "", go: "tasks" },
                      }),
                    ),
                ],
                ["o", t("Назад"), back],
              ]}
            />
          )}
          {all && <ShelfPanel onClose={() => setAll(false)} />}
        </>
      }
    >
      {/* одна подпись под подарком — что в руках (вместо прежней строки про последний трофей; трофеи — в «Все») */}
      {held && !browse && (
        <Text x={12} y={68.6} w={76} size={2.5} center>
          {held === "wrap" ? (
            t("{0}, тебя ждёт подарок!", hero)
          ) : (
            // белая строка сверху, название подарка красным — строкой ниже, обе по центру
            <>
              {g(t("{0} получил{|а} подарок:", hero))}
              <br />
              <span className="r">{giftTitle}</span>
            </>
          )}
        </Text>
      )}
    </Stage>
  );
}

/* ---------- Разговор у тележки: как ты сегодня ---------- */
const MOODS: [number, string, string, string][] = [
  [5, t("Отлично!"), t("Ура! Я тоже сияю."), t("РАДОСТЬ")],
  [4, t("Хорошо."), t("Как хорошо! Пусть так и будет."), t("ДОВОЛЬСТВО")],
  [3, t("Так себе."), t("Бывает. Я рядом."), t("СПОКОЙСТВИЕ")],
  [2, t("Грустно."), t("Обнимаю. Может, чай и плед?"), t("ГРУСТЬ")],
  [
    1,
    t("Тяжело."),
    t("Мне жаль. Ты не од{ин|на}. Давай просто отдохнём."),
    t("УСТАЛОСТЬ"),
  ],
];

export function MoodScene({
  back,
  say,
  onFeeling,
}: SceneProps & { onFeeling: (word: string) => void }) {
  const { state, update } = useStore();
  const cur = dayLog(state, dayKey()).mood;
  const name = state.look?.name ?? "";
  // подлетели к предмету (продавец, тележка) — у него своё меню рядом с ним: вопрос на это время прячется, не налезает
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setFocused(!!(e as CustomEvent).detail);
    window.addEventListener("room-focus", on);
    return () => window.removeEventListener("room-focus", on);
  }, []);
  return (
    <Stage id="mood" ui={<Bar items={[["o", t("Назад"), back]]} />}>
      <div
        className="absolute transition-opacity duration-200"
        style={{
          left: "10.5%",
          top: "66.6%",
          width: "58%",
          fontSize: "calc(var(--bh) * 0.024)",
          opacity: focused ? 0 : 1,
          pointerEvents: focused ? "none" : undefined,
        }}
      >
        {/* окно в стиле системного меню PS2, как все меню игры: имя, вопрос, ответы */}
        <div className="ps-panel" style={{ width: "140%" }}>
          <div className="ps-title px-3 pt-1.5 text-[1em]">
            {t("МИНИ-")}
            {name.toUpperCase()}
          </div>
          <div className="px-3 pb-1.5 pt-0.5 text-[1.05em] leading-tight">
            {t("Как ты себя сегодня чувствуешь?")}
          </div>
          <div className="grid grid-cols-2 border-t border-[#6aa8ff]/20 px-1 py-1">
            {MOODS.map(([v, label, reply, word]) => (
              <button
                key={v}
                className={`ps-item !gap-2 !px-2 !py-[3px] !text-[1em] ${cur === v ? "on" : ""}`}
                onClick={() => {
                  sfx.select();
                  update((d) => void (dayOf(d, dayKey()).mood = v));
                  say(gx(reply, state.look?.gender));
                  onFeeling(word);
                  back();
                }}
              >
                <span className="h-2 w-2 rounded-full bg-[#8ec0ff] shadow-[0_0_6px_#6aa8ff]" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Stage>
  );
}
