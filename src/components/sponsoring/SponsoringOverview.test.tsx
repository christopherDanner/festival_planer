import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { buttonByLabel, typeInto } from '@/lib/__tests__/domTesting';
import SponsoringOverview, { type SponsoringOverviewProps } from './SponsoringOverview';
import {
	makeAssignment,
	makeCategory,
	makeSponsoring
} from '@/lib/__tests__/sponsoringFactories';
import { festivalSponsoringTotal } from '@/lib/sponsoringTotals';
import { formatEuro } from '@/lib/money';

const plakat = makeCategory('Plakat', 200);
const transparent = makeCategory('Transparent', 300);

/* Drei Firmen, € 1.700 Geld — genau eine trifft auf „bäckerei". */
const sponsorings = [
	makeSponsoring({
		companyName: 'Bäckerei Leitner',
		assignments: [makeAssignment({ category: plakat })],
		freeAmount: 100
	}),
	makeSponsoring({
		companyName: 'Brauerei Wieselburger',
		assignments: [makeAssignment({ category: transparent })],
		freeAmount: 500
	}),
	makeSponsoring({
		companyName: 'Raiffeisenbank Scheibbs',
		assignments: [makeAssignment({ category: plakat }), makeAssignment({ category: transparent })],
		freeAmount: 100
	})
];

const noop = () => {};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const overview = (props: Partial<SponsoringOverviewProps> = {}) => (
	<SponsoringOverview
		sponsorings={sponsorings}
		categories={[plakat, transparent]}
		searchTerm=""
		categoryImpacts={{}}
		onSearchChange={noop}
		onCreate={noop}
		onTransfer={noop}
		onExportPdf={noop}
		onOpenNote={noop}
		onOpenSponsor={noop}
		onDelete={noop}
		onApply={noop}
		onRemove={noop}
		onCategoryApply={noop}
		onCategoryDelete={noop}
		{...props}
	/>
);

const render = (props: Partial<SponsoringOverviewProps> = {}) =>
	renderToStaticMarkup(overview(props));

/* Der Zettel hängt als Popover im Portal an `document.body`; jede Montage wird
danach abgeräumt, sonst findet der nächste Test einen alten. */
const roots: Root[] = [];

afterEach(async () => {
	await act(async () => {
		roots.forEach((root) => root.unmount());
	});
	roots.length = 0;
});

async function mount(props: Partial<SponsoringOverviewProps> = {}) {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(overview(props));
	});
	return {
		container,
		field: (label: string) =>
			document.body.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!,
		zettel: () => document.body.querySelector('form[aria-label^="Zettel"]'),
		press: async (label: string) => {
			const button = buttonByLabel(document.body, label);
			await act(async () => {
				button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
				button.click();
			});
		}
	};
}

describe('SponsoringOverview — Suche', () => {
	it('trägt das Suchfeld der Werkzeugleiste', () => {
		expect(render()).toContain('Firma suchen');
	});

	it('zählt an der Suche die sichtbaren Firmen', () => {
		expect(render({ searchTerm: 'bäckerei' })).toContain('1 von 3');
	});
});

describe('SponsoringOverview — ADR 0006: Kennzahl über alle, Fuß über die sichtbaren', () => {
	it('lässt Kennzahl und Maßband beim Tippen unverändert', () => {
		// Bereichskopf = Fest-Kennzahl über alle Sponsorings, egal was gefiltert ist
		expect(render()).toContain('€ 1.700');
		expect(render({ searchTerm: 'bäckerei' })).toContain('€ 1.700');
		expect(render({ searchTerm: 'gibtsnicht' })).toContain('€ 1.700');
	});

	it('nennt im Bereichskopf weiterhin alle Sponsoren', () => {
		expect(render({ searchTerm: 'bäckerei' })).toContain('3 Sponsoren');
	});

	it('zeigt dieselbe Zahl wie der Dashboard-Kasten — auch beim Tippen', () => {
		// Beide Wege gehen durch festivalSponsoringTotal über *alle* Sponsorings
		// (`numberBoxes.ts` für den Kasten, der Bereichskopf hier).
		const kennzahl = formatEuro(festivalSponsoringTotal(sponsorings));
		expect(render()).toContain(kennzahl);
		expect(render({ searchTerm: 'bäckerei' })).toContain(kennzahl);
	});

	it('rechnet den Fuß über die sichtbaren Zeilen und beschriftet den Filter', () => {
		const html = render({ searchTerm: 'bäckerei' });
		expect(html).toContain('Σ je Kategorie · 1 von 3 Firmen');
		// Karten-Fuß am Handy nach derselben Regel
		expect(html).toContain('Gesamtsumme · 1 von 3 Firmen');
	});

	it('lässt die Fuß-Beschriftung ungefiltert nackt', () => {
		const html = render();
		expect(html).toContain('Σ je Kategorie');
		expect(html).not.toContain('von 3 Firmen');
	});

	it('zeigt nur die Zeilen der Treffer', () => {
		const html = render({ searchTerm: 'bäckerei' });
		expect(html).toContain('Bäckerei Leitner');
		expect(html).not.toContain('Raiffeisenbank Scheibbs');
	});

	it('zeigt bei keinem Treffer die Hinweiszeile und keinen Fuß', () => {
		const html = render({ searchTerm: 'gibtsnicht' });
		expect(html).toContain('Keine Firma passt zu');
		expect(html).not.toContain('Σ je Kategorie');
		// auch der Karten-Fuß am Handy verschwindet („Gesamtsumme" allein steht
		// in der Unterzeile des Bereichs, der Fuß trüge die Filter-Beschriftung)
		expect(html).not.toContain('Gesamtsumme ·');
	});

	it('behält am leeren Fest denselben Satz, ob getippt wird oder nicht', () => {
		for (const searchTerm of ['', 'bau']) {
			const html = render({ sponsorings: [], searchTerm });
			expect(html).toContain('Noch keine Sponsorings erfasst');
			expect(html).not.toContain('Keine Firma passt zu');
		}
	});

	it('lässt bei jedem Filter alle Kategorie-Spalten stehen', () => {
		for (const searchTerm of ['', 'bäckerei', 'gibtsnicht']) {
			const html = render({ searchTerm });
			expect(html).toContain('Plakat');
			expect(html).toContain('Transparent');
		}
	});
});

/* Die Bereichshälften stehen beide im Markup; welche gilt, entscheidet die
Breite. Für Reihenfolge-Fragen muss der Test darum die richtige greifen. */
const DESKTOP = 'class="hidden min-[900px]:block"';
const MOBILE = 'min-[900px]:hidden"';
const desktop = (html: string) => html.split(DESKTOP)[1];
const mobile = (html: string) => html.split(MOBILE)[1].split(DESKTOP)[0];

describe('SponsoringOverview — ein Breakpoint bei 900px (#155, Vision §6)', () => {
	it('zeigt die Matrix erst ab 900px und darunter die Karten', () => {
		const html = render();

		expect(html).toContain(DESKTOP);
		expect(html).toContain(MOBILE);
		expect(desktop(html)).toContain('<table');
		expect(mobile(html)).not.toContain('<table');
		expect(mobile(html)).toContain('data-sponsoring-card');
	});

	it('zeigt am Handy je Firma eine Karte — auch gefiltert', () => {
		expect(mobile(render()).match(/data-sponsoring-card/g)).toHaveLength(3);
		expect(mobile(render({ searchTerm: 'bäckerei' })).match(/data-sponsoring-card/g)).toHaveLength(1);
	});

	it('kennt keinen md-Breakpoint mehr — zwischen 768 und 900px gäbe es sonst beide nicht', () => {
		expect(render()).not.toMatch(/\bmd:(hidden|block)\b/);
	});
});

describe('SponsoringOverview — L1: nichts da', () => {
	const leer = { sponsorings: [], categories: [] };

	it('zeigt die Anleitung statt eines Tabellengerippes', () => {
		const html = render(leer);

		expect(html).toContain('Zuerst die Preisliste');
		expect(html).not.toContain('<table');
		expect(html).not.toContain('Noch keine Sponsorings erfasst');
	});

	it('bietet beide Wege an', () => {
		const html = render(leer);

		expect(html).toContain('+ ERSTE KATEGORIE');
		expect(html).toContain('AUS EINEM FRÜHEREN FEST ÜBERNEHMEN');
	});

	it('gilt am Handy genauso — die Anleitung hängt an keiner Breite', () => {
		const html = render(leer);

		expect(html).not.toContain(DESKTOP);
		expect(html).not.toContain(MOBILE);
	});

	it('sagt im Kopf, dass noch nichts erfasst ist', () => {
		expect(render(leer)).toContain('Noch nichts erfasst');
	});

	it('führt „AUS EINEM FRÜHEREN FEST ÜBERNEHMEN" auf den Übernahme-Dialog', async () => {
		const onTransfer = vi.fn();
		const view = await mount({ ...leer, onTransfer });

		await view.press('AUS EINEM FRÜHEREN FEST ÜBERNEHMEN');

		expect(onTransfer).toHaveBeenCalledTimes(1);
	});

	it('öffnet über „+ ERSTE KATEGORIE" denselben Zettel wie „+ KATEGORIE"', async () => {
		const onCategoryApply = vi.fn();
		const view = await mount({ ...leer, onCategoryApply });

		await view.press('+ ERSTE KATEGORIE');
		await act(async () => {
			typeInto(view.field('Name'), 'Transparent');
		});
		await view.press('Übernehmen');

		expect(onCategoryApply).toHaveBeenCalledWith(null, { name: 'Transparent', value: '' });
	});
});

describe('SponsoringOverview — L2: Preisliste da, keine Firmen', () => {
	const ohneFirmen = { sponsorings: [], categories: [plakat, transparent] };

	it('lässt die Tabelle mit ihren Spalten stehen', () => {
		const html = render(ohneFirmen);

		expect(html).toContain('<table');
		expect(html).toContain('Plakat');
		expect(html).toContain('Transparent');
	});

	it('hängt den Hinweisstreifen unter die Tabelle', () => {
		const html = desktop(render(ohneFirmen));

		expect(html).toContain('Preisliste steht.');
		expect(html.indexOf('</table>')).toBeLessThan(html.indexOf('Preisliste steht.'));
	});

	it('lässt den Σ-Fuß weg, solange es keine Zeile gibt', () => {
		expect(render(ohneFirmen)).not.toContain('Σ je Kategorie');
	});

	it('zählt im Kopf die Kategorien statt der fehlenden Firmen', () => {
		expect(render(ohneFirmen)).toContain('2 Kategorien · noch keine Firma');
	});

	it('zeigt den Streifen auch am Handy', () => {
		expect(mobile(render(ohneFirmen))).toContain('Preisliste steht.');
	});

	it('führt „SPONSOREN ÜBERNEHMEN" auf den Übernahme-Dialog', async () => {
		const onTransfer = vi.fn();
		const view = await mount({ ...ohneFirmen, onTransfer });

		await view.press('SPONSOREN ÜBERNEHMEN');

		expect(onTransfer).toHaveBeenCalled();
	});
});

describe('SponsoringOverview — L3: Firmen da, keine Preisliste', () => {
	const ohnePreisliste = { categories: [] };

	it('lässt die Firmen stehen — sie sind richtig angelegt', () => {
		const html = render(ohnePreisliste);

		expect(html).toContain('Bäckerei Leitner');
		expect(html).toContain('Raiffeisenbank Scheibbs');
	});

	it('stellt den Hinweisstreifen über die Tabelle — er benennt die Ursache', () => {
		const html = desktop(render(ohnePreisliste));

		expect(html).toContain('Es fehlt die Preisliste.');
		expect(html.indexOf('Es fehlt die Preisliste.')).toBeLessThan(html.indexOf('<table'));
	});

	it('stellt ihn am Handy genauso über die Karten', () => {
		const html = mobile(render(ohnePreisliste));

		expect(html.indexOf('Es fehlt die Preisliste.')).toBeLessThan(html.indexOf('Bäckerei Leitner'));
	});

	it('nennt im Kopf die Sponsoren und die fehlenden Kategorien', () => {
		expect(render(ohnePreisliste)).toContain('3 Sponsoren · keine Kategorien');
	});

	it('führt „KATEGORIEN ÜBERNEHMEN" auf den Übernahme-Dialog', async () => {
		const onTransfer = vi.fn();
		const view = await mount({ ...ohnePreisliste, onTransfer });

		await view.press('KATEGORIEN ÜBERNEHMEN');

		expect(onTransfer).toHaveBeenCalled();
	});
});

describe('SponsoringOverview — voller Zustand', () => {
	it('zeigt weder Anleitung noch Hinweisstreifen', () => {
		const html = render();

		expect(html).not.toContain('Zuerst die Preisliste');
		expect(html).not.toContain('Preisliste steht.');
		expect(html).not.toContain('Es fehlt die Preisliste.');
	});
});

describe('SponsoringOverview — „+ KATEGORIE" legt die Preisliste an', () => {
	it('trägt den Knopf in der Werkzeugleiste', () => {
		expect(render()).toContain('aria-label="Kategorie anlegen"');
	});

	it('öffnet denselben Zettel im Anlege-Modus: leer, ohne Löschen', async () => {
		const view = await mount();

		await view.press('Kategorie');

		expect(view.field('Name').value).toBe('');
		expect(view.field('Standardwert').value).toBe('');
		expect(view.zettel()?.textContent).not.toContain('Kategorie löschen');
	});

	it('legt über Übernehmen eine Kategorie ohne Standardwert an', async () => {
		const onCategoryApply = vi.fn();
		const view = await mount({ onCategoryApply });

		await view.press('Kategorie');
		await act(async () => {
			typeInto(view.field('Name'), 'Logo Speisekarte');
		});
		await view.press('Übernehmen');

		expect(onCategoryApply).toHaveBeenCalledWith(null, { name: 'Logo Speisekarte', value: '' });
		expect(view.zettel()).toBeNull();
	});
});

describe('SponsoringOverview — die eben angelegte Zeile (#153)', () => {
	const brauerei = sponsorings[1];

	it('heißt „+ SPONSOR" in der Werkzeugleiste', async () => {
		const onCreate = vi.fn();
		const view = await mount({ onCreate });
		await view.press('Sponsor');
		expect(onCreate).toHaveBeenCalled();
	});

	it('hebt die neue Zeile in Matrix und Karte hervor — und nur sie', async () => {
		Element.prototype.scrollIntoView = vi.fn();
		const view = await mount({ newSponsoringId: brauerei.id });

		const marked = [...view.container.querySelectorAll('.animate-blitz-gruen')];
		expect(marked).toHaveLength(2);
		marked.forEach((el) => {
			const row = el.closest('[data-sponsoring-id]')!;
			expect(row.getAttribute('data-sponsoring-id')).toBe(brauerei.id);
			expect(row.textContent).toContain('Brauerei Wieselburger');
		});
	});

	it('rollt die neue Zeile ins Bild', async () => {
		// Sonst landet sie alphabetisch irgendwo, und der Klick scheint nichts
		// getan zu haben (#153).
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		await mount({ newSponsoringId: brauerei.id });

		expect(scrollIntoView).toHaveBeenCalledTimes(1);
		const row = scrollIntoView.mock.contexts[0] as Element;
		expect(row.getAttribute('data-sponsoring-id')).toBe(brauerei.id);
	});

	it('rollt nichts und hebt nichts hervor, solange nichts angelegt wurde', async () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		const view = await mount();

		expect(view.container.querySelector('.animate-blitz-gruen')).toBeNull();
		expect(scrollIntoView).not.toHaveBeenCalled();
	});
});
