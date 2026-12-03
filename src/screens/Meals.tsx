import { useEffect, useMemo, useState } from 'react';
import type { ActivityLevel, MealEntry, NutritionGoal, NutritionSex } from '../types.ts';
import { useStore } from '../lib/store.tsx';
import { getLang, localeFor, t, tr, useT } from '../lib/i18n.ts';
import { aiConfigured, estimateMeal, estimateMealPhoto, suggestMeals, type MealIdea } from '../lib/ai.ts';
import { fileToMealPhoto } from '../lib/image.ts';
import {
  deleteMealPhoto,
  dropOrphanMealPhotos,
  listMealPhotos,
  mealPhotoToKeep,
  photosSupported,
  saveMealPhoto,
} from '../lib/photos.ts';
import PhotoCapture from '../components/PhotoCapture.tsx';
import {
  ACTIVITY_FACTOR,
  GOAL_DELTA,
  basalMetabolicRate,
  cmToFtIn,
  dayTotals,
  ftInToCm,
  mealAdvice,
  mealsForDay,
  targetsFor,
  weekNutrition,
  weightFor,
  weightFromUnit,
  favouriteFromMeal,
  mealFromFavourite,
  weightInUnit,
  type MealItem,
} from '../lib/nutrition.ts';
import type { FavouriteMeal } from '../types.ts';
import { isValidBarcode, lookupBarcode, type BarcodeFood } from '../lib/food.ts';
import { addDays, dayKey, uid } from '../lib/format.ts';
import { sessionKcal } from '../lib/calories.ts';
import { Chip, Modal, PageHead, ProgressBar, Ring, SectionHead, Segmented, Stepper } from '../components/ui.tsx';
import { IconCamera, IconClose, IconFlame, IconPin, IconPlus, IconQr, IconSparkle, IconTrash } from '../components/Icons.tsx';

const LOG_MODES = ['Describe', 'Photo', 'Barcode', 'Manual'] as const;

const ACTIVITY_OPTIONS: { level: ActivityLevel; label: string }[] = [
  { level: 'low', label: 'Mostly sitting' },
  { level: 'light', label: 'Light training' },
  { level: 'moderate', label: 'Training 3–5 days' },
  { level: 'high', label: 'Training 6–7 days' },
];

const GOAL_OPTIONS: { goal: NutritionGoal; label: string }[] = [
  { goal: 'lose', label: 'Lose weight' },
  { goal: 'maintain', label: 'Stay the same' },
  { goal: 'gain', label: 'Gain weight' },
];

const SEX_OPTIONS: { sex: NutritionSex; label: string }[] = [
  { sex: 'male', label: 'male' },
  { sex: 'female', label: 'female' },
];

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `meal-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

function clockOf(iso: string): string {
  return new Date(iso).toLocaleTimeString(localeFor(), { hour: '2-digit', minute: '2-digit' });
}

export default function Meals({ navigate }: { navigate: (path: string) => void }) {
  const { state, update } = useStore();
  useT();
  const today = dayKey();
  const targets = useMemo(() => targetsFor(state.nutrition), [state.nutrition]);
  const totals = useMemo(() => dayTotals(state.meals, today), [state.meals, today]);
  const week = useMemo(() => weekNutrition(state.meals), [state.meals]);
  const advice = useMemo(() => mealAdvice(totals, targets), [totals, targets]);
  const todayMeals = useMemo(
    () => mealsForDay(state.meals, today).slice().reverse(),
    [state.meals, today],
  );
  const burned = useMemo(
    () =>
      state.sessions
        .filter((session) => dayKey(session.startedAt) === today)
        .reduce((sum, session) => sum + sessionKcal(session), 0),
    [state.sessions, today],
  );

  const [mode, setMode] = useState<(typeof LOG_MODES)[number]>('Describe');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [estimate, setEstimate] = useState<MealItem[] | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoHint, setPhotoHint] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [keepPhoto, setKeepPhoto] = useState(false);
  const [mealPhotos, setMealPhotos] = useState<Record<string, string>>({});
  const [manual, setManual] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  const [ideas, setIdeas] = useState<MealIdea[]>([]);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [barcodeFood, setBarcodeFood] = useState<BarcodeFood | null>(null);
  const [draft, setDraft] = useState(state.nutrition);
  const unit = state.settings.weightUnit;
  const feetInches = cmToFtIn(draft.heightCm ?? 178);

  const left = targets.kcal - totals.kcal;
  const ring = targets.kcal > 0 ? Math.min(1, totals.kcal / targets.kcal) : 0;
  const weekMax = Math.max(targets.kcal, ...week.days.map((day) => day.kcal), 1);

  const addEntries = (entries: MealEntry[]) => {
    if (!entries.length) return;
    update({ meals: [...state.meals, ...entries] });
  };

  // Kept meal photos live in IndexedDB; the log only knows the meal ids. A photo
  // whose entry was deleted or aged out is removed instead of lingering.
  useEffect(() => {
    if (!photosSupported()) return;
    let cancelled = false;
    void (async () => {
      try {
        const photos = await listMealPhotos();
        const mealIds = state.meals.map((meal) => meal.id);
        await dropOrphanMealPhotos(photos, mealIds);
        if (cancelled) return;
        const kept = new Set(mealIds);
        setMealPhotos(
          Object.fromEntries(
            photos.filter((photo) => kept.has(photo.mealId)).map((photo) => [photo.mealId, photo.dataUrl]),
          ),
        );
      } catch {
        /* photos are a nicety; the log still works without them */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state.meals]);

  const describeWithAi = async () => {
    setBusy(true);
    setMessage(null);
    setEstimate(null);
    try {
      const result = await estimateMeal(description, getLang());
      if (!result.items.length) {
        setMessage({
          tone: 'error',
          text: result.note ?? t('Nothing in that text looked like food. Try naming the food and the amount.'),
        });
      } else {
        setEstimate(result.items);
      }
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('The AI request failed.') });
    } finally {
      setBusy(false);
    }
  };

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    setEstimate(null);
    setPhotoBusy(true);
    try {
      setPhoto(await fileToMealPhoto(file));
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('That image could not be read.') });
    } finally {
      setPhotoBusy(false);
    }
  };

  const analysePhoto = async () => {
    if (!photo) return;
    setBusy(true);
    setMessage(null);
    setEstimate(null);
    try {
      const result = await estimateMealPhoto(photo, getLang(), photoHint);
      if (!result.items.length) {
        setMessage({
          tone: 'error',
          text: result.note ?? t('No food in that photo. Try a clearer picture of the plate.'),
        });
      } else {
        setEstimate(result.items);
      }
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('The AI request failed.') });
    } finally {
      setBusy(false);
    }
  };

  const acceptEstimate = async () => {
    if (!estimate) return;
    const at = new Date().toISOString();
    const entries: MealEntry[] = estimate.map((item) => ({
      id: newId(),
      at,
      name: item.name,
      ...(item.grams ? { grams: item.grams } : {}),
      kcal: item.kcal,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      source: 'ai',
    }));
    // The numbers are saved either way. The photo only stays if it was asked for,
    // and it is written before the entry so the reload below sees both.
    const keptPhoto = mealPhotoToKeep(keepPhoto, photo, entries[0]?.id ?? null, at);
    if (keptPhoto) {
      try {
        await saveMealPhoto(keptPhoto);
        setMealPhotos((current) => ({ ...current, [keptPhoto.mealId]: keptPhoto.dataUrl }));
      } catch {
        /* a failed photo write must not stop the meal from being logged */
      }
    }
    addEntries(entries);

    const hadPhoto = Boolean(photo);
    setEstimate(null);
    setDescription('');
    setPhoto(null);
    setPhotoHint('');
    setKeepPhoto(false);
    setMessage({
      tone: 'ok',
      text: hadPhoto
        ? keptPhoto
          ? t('Added to today, photo kept.')
          : t('Added to today. The photo was deleted — only the numbers were saved.')
        : t('Added to today.'),
    });
  };

  const addManual = () => {
    const kcal = Number(manual.kcal);
    const name = manual.name.trim();
    if (!name || !(kcal > 0)) {
      setMessage({ tone: 'error', text: t('A name and the calories are enough.') });
      return;
    }
    addEntries([
      {
        id: newId(),
        at: new Date().toISOString(),
        name,
        kcal: Math.round(kcal),
        protein: Math.round(Number(manual.protein) || 0),
        carbs: Math.round(Number(manual.carbs) || 0),
        fat: Math.round(Number(manual.fat) || 0),
        source: 'manual',
      },
    ]);
    setManual({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
    setMessage({ tone: 'ok', text: t('Added to today.') });
  };

  const removeMeal = (id: string) => {
    update({ meals: state.meals.filter((meal) => meal.id !== id) });
    if (mealPhotos[id]) removeMealPhoto(id, false);
  };

  const removeMealPhoto = (mealId: string, announce = true) => {
    setMealPhotos((current) => {
      const next = { ...current };
      delete next[mealId];
      return next;
    });
    void deleteMealPhoto(mealId).catch(() => undefined);
    if (announce) setMessage({ tone: 'ok', text: t('Photo deleted. The meal is still logged.') });
  };

  const yesterdayKey = dayKey(addDays(new Date(), -1));
  const yesterdayMeals = useMemo(() => mealsForDay(state.meals, yesterdayKey), [state.meals, yesterdayKey]);

  /** Same time of day as yesterday, on today's date. */
  const atToday = (iso: string) => {
    const before = new Date(iso);
    const now = new Date();
    now.setHours(before.getHours(), before.getMinutes(), 0, 0);
    return now.toISOString();
  };

  const repeatYesterday = () => {
    if (!yesterdayMeals.length) return;
    addEntries(yesterdayMeals.map((meal) => ({ ...meal, id: newId(), at: atToday(meal.at) })));
    setMessage({
      tone: 'ok',
      text: t('{count} meals copied from yesterday.', { count: yesterdayMeals.length }),
    });
  };

  const addFavourite = (favourite: FavouriteMeal) => {
    addEntries([mealFromFavourite(favourite, newId(), new Date().toISOString())]);
    setMessage({ tone: 'ok', text: t('{name} added.', { name: favourite.name }) });
  };

  const toggleFavourite = (meal: MealEntry) => {
    const favourite = favouriteFromMeal(meal);
    const exists = state.favouriteMeals.some((item) => item.id === favourite.id);
    update({
      favouriteMeals: exists
        ? state.favouriteMeals.filter((item) => item.id !== favourite.id)
        : [...state.favouriteMeals, favourite].slice(-40),
    });
  };

  const lookUpBarcode = async () => {
    if (!isValidBarcode(barcode)) {
      setMessage({ tone: 'error', text: t('A barcode is 8 to 14 digits.') });
      return;
    }
    setBarcodeBusy(true);
    setMessage(null);
    setBarcodeFood(null);
    try {
      const food = await lookupBarcode(barcode);
      if (!food) {
        setMessage({ tone: 'error', text: t('That barcode is not in the open food database yet. Log it by hand instead.') });
      } else {
        setBarcodeFood(food);
      }
    } catch {
      setMessage({ tone: 'error', text: t('The food database could not be reached. Check the connection and try again.') });
    } finally {
      setBarcodeBusy(false);
    }
  };

  const addBarcodeFood = () => {
    if (!barcodeFood) return;
    addEntries([
      {
        id: newId(),
        at: new Date().toISOString(),
        name: barcodeFood.name,
        grams: barcodeFood.grams,
        kcal: barcodeFood.kcal,
        protein: barcodeFood.protein,
        carbs: barcodeFood.carbs,
        fat: barcodeFood.fat,
        source: 'quick',
      },
    ]);
    setBarcodeFood(null);
    setBarcode('');
    setMessage({ tone: 'ok', text: t('Added to today.') });
  };

  const askForIdeas = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setIdeas(
        await suggestMeals({
          leftKcal: left,
          leftProtein: targets.protein - totals.protein,
          goal: state.nutrition.goal,
          lang: getLang(),
        }),
      );
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('The AI request failed.') });
    } finally {
      setBusy(false);
    }
  };

  const saveGoals = () => {
    update({ nutrition: draft });
    setGoalsOpen(false);
    setMessage({ tone: 'ok', text: t('Targets updated.') });
  };

  const draftTargets = targetsFor(draft);

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Food')}
        title={t('Eat for the corner.')}
        sub={t('A food log that stays on this device. Every number is an estimate, not medical advice.')}
        onBack={() => navigate('home')}
      />

      <section className="card level-card">
        <div className="level-row">
          <Ring progress={ring} size={92} stroke={6}>
            <span className="display level-big">{totals.kcal}</span>
            <span className="tiny muted">{t('of {target} kcal', { target: targets.kcal })}</span>
          </Ring>
          <div className="level-info">
            <span className="eyebrow">{t('Calories today')}</span>
            <p className="display level-name">
              {left >= 0 ? t('{left} kcal left', { left }) : t('{over} kcal over', { over: Math.abs(left) })}
            </p>
            <p className="tiny muted">
              {targets.estimated
                ? t('Target built from default height, age and weight. Add yours in Goals.')
                : t('Target built from your weight, height, age and training.')}
            </p>
            <ProgressBar value={totals.kcal} max={targets.kcal} />
          </div>
        </div>
        <div className="goal-rows">
          <div className="goal-row">
            <span className="tiny muted">{t('Protein')}</span>
            <span className="small">
              {totals.protein} / {targets.protein} g
            </span>
          </div>
          <ProgressBar value={totals.protein} max={targets.protein} />
          <div className="goal-row">
            <span className="tiny muted">{t('Carbs')}</span>
            <span className="small">
              {totals.carbs} / {targets.carbs} g
            </span>
          </div>
          <ProgressBar value={totals.carbs} max={targets.carbs} />
          <div className="goal-row">
            <span className="tiny muted">{t('Fat')}</span>
            <span className="small">
              {totals.fat} / {targets.fat} g
            </span>
          </div>
          <ProgressBar value={totals.fat} max={targets.fat} />
        </div>
        <div className="insight-row">
          <span>
            <strong>{week.averageKcal}</strong>{' '}
            {t(week.daysLogged === 1 ? 'kcal average over {days} logged day' : 'kcal average over {days} logged days', {
              days: week.daysLogged,
            })}
          </span>
          <span>
            <strong>{burned}</strong> {t('kcal trained today (not added back)')}
          </span>
          <button type="button" className="text-link" onClick={() => setGoalsOpen(true)}>
            {t('Goals')}
          </button>
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('Log a meal')} />
        <Segmented options={LOG_MODES} value={mode} onChange={setMode} />
        {mode === 'Describe' && (
          <>
            <label className="field mt-12">
              <span className="eyebrow">{t('What did you eat?')}</span>
              <textarea
                className="input textarea"
                rows={3}
                placeholder={t('e.g. two slices of bread with cheese and a glass of milk')}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setMessage(null);
                }}
              />
            </label>
            {aiConfigured() ? (
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => void describeWithAi()}
                disabled={busy || !description.trim()}
              >
                <IconSparkle size={15} /> {busy ? t('Reading…') : t('Estimate with AI')}
              </button>
            ) : (
              <>
                <p className="tiny muted">{t('No AI key yet. Add one in Profile → AI, or log the meal by hand.')}</p>
                <div className="combo-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => navigate('profile')}>
                    {t('Open Profile')}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setMode('Manual')}>
                    {t('Log by hand')}
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {mode === 'Photo' && (
          <>
            <span className="eyebrow block mt-12">{t('Photo of the meal')}</span>
            <div className="combo-actions mt-8">
              <button type="button" className="btn btn-primary" onClick={() => setCaptureOpen(true)}>
                <IconCamera size={15} /> {t('Take a photo')}
              </button>
              <label className="btn btn-ghost">
                {t('Choose a file')}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void choosePhoto(file);
                  }}
                />
              </label>
            </div>
            {photo && <img className="meal-photo" src={photo} alt={t('Meal photo')} />}
            <label className="field">
              <span className="eyebrow">{t('Anything the photo misses? (optional)')}</span>
              <input
                className="input"
                value={photoHint}
                placeholder={t('e.g. the dressing is low-fat')}
                onChange={(event) => {
                  setPhotoHint(event.target.value);
                  setMessage(null);
                }}
              />
            </label>
            {aiConfigured() ? (
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => void analysePhoto()}
                disabled={busy || photoBusy || !photo}
              >
                <IconCamera size={15} /> {busy ? t('Reading…') : t('Analyse the photo')}
              </button>
            ) : (
              <>
                <p className="tiny muted">{t('Photo analysis needs an AI key. Add one in Profile → AI, or log the meal by hand.')}</p>
                <div className="combo-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => navigate('profile')}>
                    {t('Open Profile')}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setMode('Manual')}>
                    {t('Log by hand')}
                  </button>
                </div>
              </>
            )}
            {photoBusy && <p className="tiny muted">{t('Preparing the photo…')}</p>}
            <p className="tiny muted">
              {t('The photo is resized on this device and sent only to your AI provider for this one answer. Keep it with the meal if you want it in the log; otherwise it is deleted when you save.')}
            </p>
          </>
        )}

        {estimate && (
          <div className="mt-12">
            <span className="eyebrow">{t('Check the estimate')}</span>
            <div className="logged-sets">
              {estimate.map((item, index) => (
                <div className="logged-set-row" key={`${item.name}-${index}`}>
                  <span className="small">{item.name}</span>
                  <span className="tiny muted">
                    {t('{kcal} kcal · P {protein} · C {carbs} · F {fat}', {
                      kcal: item.kcal,
                      protein: item.protein,
                      carbs: item.carbs,
                      fat: item.fat,
                    })}
                  </span>
                </div>
              ))}
            </div>
            {photo && (
              <>
                <label className="keep-toggle">
                  <input
                    type="checkbox"
                    checked={keepPhoto}
                    onChange={(event) => setKeepPhoto(event.target.checked)}
                  />
                  <span className="small">{t('Keep the photo with this meal')}</span>
                </label>
                <p className="tiny muted">
                  {t('Off: the photo is deleted when you save, so only the numbers stay on this device.')}
                </p>
              </>
            )}
            <div className="combo-actions">
              <button type="button" className="btn btn-primary" onClick={() => void acceptEstimate()}>
                <IconPlus size={15} /> {t('Add all')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setEstimate(null)}>
                {t('Cancel')}
              </button>
            </div>
            <p className="tiny muted">{t('The AI guesses from the words or the photo, not from a database. Fix anything that looks wrong above.')}</p>
          </div>
        )}

        {mode === 'Barcode' && (
          <>
            <label className="field mt-12">
              <span className="eyebrow">{t('Barcode')}</span>
              <input
                className="input"
                inputMode="numeric"
                value={barcode}
                placeholder={t('e.g. 7038010000850')}
                onChange={(event) => {
                  setBarcode(event.target.value.replace(/\D/g, ''));
                  setMessage(null);
                  setBarcodeFood(null);
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void lookUpBarcode()}
              disabled={barcodeBusy || !isValidBarcode(barcode)}
            >
              <IconQr size={15} /> {barcodeBusy ? t('Looking it up…') : t('Look up the barcode')}
            </button>
            {barcodeFood && (
              <div className="notice mt-12">
                <span className="small">{barcodeFood.name}</span>
                <span className="tiny muted block">
                  {t('Per {grams} g · {kcal} kcal · P {protein} · C {carbs} · F {fat}', {
                    grams: barcodeFood.grams,
                    kcal: barcodeFood.kcal,
                    protein: barcodeFood.protein,
                    carbs: barcodeFood.carbs,
                    fat: barcodeFood.fat,
                  })}
                </span>
                <button type="button" className="btn btn-primary btn-sm mt-12" onClick={addBarcodeFood}>
                  <IconPlus size={14} /> {t('Add this portion')}
                </button>
              </div>
            )}
            <p className="tiny muted">
              {t('The numbers come from OpenFoodFacts, an open database. Scanned products are cached on this device.')}
            </p>
          </>
        )}

        {mode === 'Manual' && (
          <>
            <div className="field-row mt-12">
              <label className="field">
                <span className="eyebrow">{t('Name')}</span>
                <input
                  className="input"
                  value={manual.name}
                  placeholder={t('Cheese sandwich')}
                  onChange={(event) => setManual({ ...manual, name: event.target.value })}
                />
              </label>
              <label className="field">
                <span className="eyebrow">{t('kcal')}</span>
                <input
                  className="input"
                  inputMode="numeric"
                  value={manual.kcal}
                  placeholder="320"
                  onChange={(event) => setManual({ ...manual, kcal: event.target.value })}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="eyebrow">{t('Protein g')}</span>
                <input
                  className="input"
                  inputMode="numeric"
                  value={manual.protein}
                  placeholder="16"
                  onChange={(event) => setManual({ ...manual, protein: event.target.value })}
                />
              </label>
              <label className="field">
                <span className="eyebrow">{t('Carbs g')}</span>
                <input
                  className="input"
                  inputMode="numeric"
                  value={manual.carbs}
                  placeholder="30"
                  onChange={(event) => setManual({ ...manual, carbs: event.target.value })}
                />
              </label>
              <label className="field">
                <span className="eyebrow">{t('Fat g')}</span>
                <input
                  className="input"
                  inputMode="numeric"
                  value={manual.fat}
                  placeholder="14"
                  onChange={(event) => setManual({ ...manual, fat: event.target.value })}
                />
              </label>
            </div>
            <button type="button" className="btn btn-primary btn-block" onClick={addManual}>
              <IconPlus size={15} /> {t('Add meal')}
            </button>
          </>
        )}
        {message && (
          <p className={message.tone === 'ok' ? 'notice' : 'form-error'} role="status">
            {message.text}
          </p>
        )}
      </section>

      <section className="card">
        <SectionHead title={t('Today')} action={t('Log a meal')} onAction={() => setMode('Describe')} />
        {todayMeals.length === 0 ? (
          <p className="small muted">{t('Nothing logged today. One entry is enough to see the day take shape.')}</p>
        ) : (
          <div className="logged-sets">
            {todayMeals.map((meal) => (
              <div className="logged-set-row" key={meal.id}>
                {mealPhotos[meal.id] && (
                  <img className="meal-thumb" src={mealPhotos[meal.id]} alt={t('Meal photo')} />
                )}
                <span className="small">
                  {clockOf(meal.at)} · {meal.name}
                </span>
                <span className="tiny muted">
                  {t('{kcal} kcal · P {protein} · C {carbs} · F {fat}', {
                    kcal: meal.kcal,
                    protein: meal.protein,
                    carbs: meal.carbs,
                    fat: meal.fat,
                  })}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Save {name} as a favourite', { name: meal.name })}
                    aria-pressed={state.favouriteMeals.some((item) => item.id === favouriteFromMeal(meal).id)}
                    onClick={() => toggleFavourite(meal)}
                  >
                    <IconPin size={14} />
                  </button>
                  {mealPhotos[meal.id] && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('Delete photo')}
                      title={t('Delete photo')}
                      onClick={() => removeMealPhoto(meal.id)}
                    >
                      <IconClose size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Remove {name}', { name: meal.name })}
                    onClick={() => removeMeal(meal.id)}
                  >
                    <IconTrash size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
        {yesterdayMeals.length > 0 && (
          <button type="button" className="btn btn-ghost btn-block mt-12" onClick={repeatYesterday}>
            <IconSparkle size={15} />{' '}
            {t('Repeat yesterday ({count} meals)', { count: yesterdayMeals.length })}
          </button>
        )}
      </section>

      {state.favouriteMeals.length > 0 && (
        <section className="card">
          <SectionHead title={t('Saved meals')} />
          <div className="chip-wrap">
            {state.favouriteMeals.map((favourite) => (
              <Chip key={favourite.id} active={false} onClick={() => addFavourite(favourite)}>
                {favourite.name} · {favourite.kcal}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{t('One tap logs it again. Pin a meal from today to add it here.')}</p>
        </section>
      )}

      <section className="card">
        <SectionHead title={t('What should I eat?')} />
        {advice.map((line) => (
          <p className="small" key={line}>
            <IconFlame size={14} /> {line}
          </p>
        ))}
        {ideas.length > 0 && (
          <div className="logged-sets mt-12">
            {ideas.map((idea) => (
              <div className="logged-set-row" key={idea.title}>
                <span className="small">{idea.title}</span>
                <span className="tiny muted">
                  {t('{kcal} kcal · {protein} g protein', { kcal: idea.kcal, protein: idea.protein })}
                </span>
              </div>
            ))}
          </div>
        )}
        {aiConfigured() ? (
          <button type="button" className="btn btn-ghost btn-block mt-12" onClick={() => void askForIdeas()} disabled={busy}>
            <IconSparkle size={15} /> {busy ? t('Thinking…') : t('Suggest meals that fit')}
          </button>
        ) : (
          <p className="tiny muted mt-12">{t('Add an AI key in Profile → AI to get meal suggestions for what is left today.')}</p>
        )}
      </section>

      <section className="card">
        <SectionHead title={t('Last 7 days')} />
        <div className="mix">
          {week.days.map((day) => (
            <div className="mix-row" key={day.date}>
              <span className="mix-label">
                {new Date(`${day.date}T12:00:00`).toLocaleDateString(localeFor(), { weekday: 'short' })}
              </span>
              <span className="mix-track" aria-hidden>
                <span
                  className="mix-fill"
                  style={{ width: `${day.kcal ? Math.max(4, Math.round((day.kcal / weekMax) * 100)) : 0}%` }}
                />
              </span>
              <span className="mix-count tiny muted">{day.logged ? `${day.kcal} kcal` : t('not logged')}</span>
            </div>
          ))}
        </div>
        <p className="tiny muted mt-12">
          {t(
            week.daysLogged === 1
              ? 'Average {kcal} kcal over {days} logged day · protein {protein} g a day.'
              : 'Average {kcal} kcal over {days} logged days · protein {protein} g a day.',
            { kcal: week.averageKcal, days: week.daysLogged, protein: week.averageProtein },
          )}
        </p>
      </section>

      <section className="card recovery-card">
        <span className="eyebrow">{t('How the target is built')}</span>
        <p className="small">
          {t('Maintenance {maintenance} kcal (BMR {bmr} × {factor}). {goal} moves it by {delta} kcal.', {
            maintenance: targets.maintenance,
            bmr: targets.bmr,
            factor: ACTIVITY_FACTOR[state.nutrition.activity],
            goal: tr(GOAL_OPTIONS.find((option) => option.goal === state.nutrition.goal)?.label ?? 'Stay the same'),
            delta: GOAL_DELTA[state.nutrition.goal],
          })}
        </p>
        <p className="tiny muted">
          {t('Training calories are shown for context only and never added back to the target — the estimate is too rough to eat against.')}
        </p>
        <button type="button" className="text-link" onClick={() => setGoalsOpen(true)}>
          {t('Change weight, goal or activity →')}
        </button>
      </section>

      <PhotoCapture
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onCapture={(dataUrl) => {
          setCaptureOpen(false);
          setPhoto(dataUrl);
          setEstimate(null);
          setMessage(null);
        }}
      />

      <Modal
        open={goalsOpen}
        onClose={() => setGoalsOpen(false)}
        title={t('Nutrition goals')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setGoalsOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={saveGoals}>
              {t('Save')}
            </button>
          </div>
        }
      >
        <div className="field-row">
          <label className="field">
            <span className="eyebrow">{unit === 'lb' ? t('Weight (lb)') : t('Weight (kg)')}</span>
            <input
              className="input"
              inputMode="decimal"
              value={draft.weightKg === undefined ? '' : weightInUnit(draft.weightKg, unit)}
              placeholder={unit === 'lb' ? '165' : '75'}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  weightKg: event.target.value ? weightFromUnit(Number(event.target.value), unit) : undefined,
                })
              }
            />
          </label>
          {unit === 'lb' ? (
            <label className="field">
              <span className="eyebrow">{t('Height (ft/in)')}</span>
              <span className="field-row">
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label={t('Feet')}
                  value={feetInches.ft}
                  onChange={(event) => setDraft({ ...draft, heightCm: ftInToCm(Number(event.target.value), feetInches.inch) })}
                />
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label={t('Inches')}
                  value={feetInches.inch}
                  onChange={(event) => setDraft({ ...draft, heightCm: ftInToCm(feetInches.ft, Number(event.target.value)) })}
                />
              </span>
            </label>
          ) : (
            <label className="field">
              <span className="eyebrow">{t('Height (cm)')}</span>
              <input
                className="input"
                inputMode="numeric"
                value={draft.heightCm ?? ''}
                placeholder="178"
                onChange={(event) =>
                  setDraft({ ...draft, heightCm: event.target.value ? Number(event.target.value) : undefined })
                }
              />
            </label>
          )}
          <label className="field">
            <span className="eyebrow">{t('Age')}</span>
            <input
              className="input"
              inputMode="numeric"
              value={draft.age ?? ''}
              placeholder="30"
              onChange={(event) => setDraft({ ...draft, age: event.target.value ? Number(event.target.value) : undefined })}
            />
          </label>
        </div>

        <span className="eyebrow block mt-12">{t('Sex')}</span>
        <div className="chip-wrap mt-8">
          {SEX_OPTIONS.map((option) => (
            <Chip
              key={option.sex}
              active={(draft.sex ?? 'male') === option.sex}
              onClick={() => setDraft({ ...draft, sex: option.sex })}
            >
              {tr(option.label)}
            </Chip>
          ))}
        </div>

        <span className="eyebrow block mt-16">{t('Training')}</span>
        <div className="chip-wrap mt-8">
          {ACTIVITY_OPTIONS.map((option) => (
            <Chip
              key={option.level}
              active={draft.activity === option.level}
              onClick={() => setDraft({ ...draft, activity: option.level })}
            >
              {tr(option.label)}
            </Chip>
          ))}
        </div>

        <span className="eyebrow block mt-16">{t('Goal')}</span>
        <div className="chip-wrap mt-8">
          {GOAL_OPTIONS.map((option) => (
            <Chip
              key={option.goal}
              active={draft.goal === option.goal}
              onClick={() =>
                setDraft({
                  ...draft,
                  goal: option.goal,
                  rateKgPerWeek: option.goal === 'lose' ? -0.5 : option.goal === 'gain' ? 0.25 : 0,
                })
              }
            >
              {tr(option.label)}
            </Chip>
          ))}
        </div>

        <div className="divider" />
        <Stepper
          label={t('Protein per kg')}
          value={draft.proteinGPerKg}
          display={`${draft.proteinGPerKg.toFixed(1)} g`}
          onChange={(value) => setDraft({ ...draft, proteinGPerKg: value })}
          min={1.2}
          max={2.2}
          step={0.1}
        />

        <div className="goal-rows mt-12">
          <div className="goal-row">
            <span className="tiny muted">{t('Maintenance')}</span>
            <span className="small">{draftTargets.maintenance} kcal</span>
          </div>
          <div className="goal-row">
            <span className="tiny muted">{t('Daily target')}</span>
            <span className="small">{draftTargets.kcal} kcal</span>
          </div>
          <div className="goal-row">
            <span className="tiny muted">{t('Protein target')}</span>
            <span className="small">{draftTargets.protein} g</span>
          </div>
        </div>
        <p className="tiny muted">
          {t('Weight {weight} {unit} · BMR {bmr} kcal at rest. Built with Mifflin-St Jeor.', {
            weight: weightInUnit(weightFor(draft), unit),
            unit,
            bmr: Math.round(basalMetabolicRate(draft, weightFor(draft))),
          })}
        </p>
      </Modal>
    </div>
  );
}
