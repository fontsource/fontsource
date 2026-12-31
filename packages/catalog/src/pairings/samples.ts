import { sampleKey } from '@fontsource-utils/formats/pairings';

import { type Family, regionalScripts, scriptSamples } from './data.ts';
export type Samples = Record<
	string,
	{ heading: string; body: string; region?: string }
>;
export function publicSamples(
	specimens: Record<string, { title?: string; paragraph?: string }>,
	languages: Record<
		string,
		{ script: string; sampleText?: { short: string; long?: string } }
	>,
) {
	const result: Samples = {};
	for (const [id, lang] of Object.entries(languages)) {
		const heading = specimens[id]?.title ?? lang.sampleText?.short;
		const body = specimens[id]?.paragraph ?? lang.sampleText?.long ?? heading;
		if (heading && body) {
			result[sampleKey(id)] = {
				heading,
				body,
				region: regionalScripts.includes(lang.script) ? lang.script : undefined,
			};
		}
	}
	const samples: Record<string, [string | undefined, string | undefined]> = {
		en: [
			'The quiet outdoors',
			'Field notes, walking routes and places to stay a little longer.',
		],
		uk: [
			'Місто біля моря',
			'Київ, Україна. Відкрийте для себе затишні кав’ярні й тихі вулиці.',
		],
		vi: [
			'Một ngày mới',
			'Tiếng Việt • Buổi sáng yên bình bên những con phố nhỏ.',
		],
		ar: [
			'حكايات من المدينة',
			'جولة بين شوارع المدينة القديمة وأسواقها في ضوء الصباح.',
		],
		'ar-en': [
			'أهلاً بكم في بيروت',
			'A local guide to Beirut, from the waterfront to the old markets.',
		],
		ja: [specimens.ja_Jpan?.title, specimens.ja_Jpan?.paragraph],
		ko: ['북풍과 태양', specimens.ko_Kore?.paragraph],
		'zh-Hans': ['北风与太阳', specimens.zh_Hans?.paragraph],
		bn: [specimens.bn_Beng?.title, specimens.bn_Beng?.paragraph],
		he: [specimens.he_Hebr?.title, specimens.he_Hebr?.paragraph],
		ta: [specimens.ta_Taml?.title, specimens.ta_Taml?.paragraph],
		am: [specimens.am_Ethi?.title, specimens.am_Ethi?.paragraph],
		ka: [specimens.ka_Geor?.title, specimens.ka_Geor?.paragraph],
		hi: ['सुबह की सैर', 'शहर के पुराने रास्तों पर सुबह की धूप में एक नई कहानी मिलती है।'],
	};

	for (const [id, [heading, body]] of Object.entries(samples)) {
		if (heading && body) {
			result[id] = {
				heading,
				body,
				region: regionalScripts.find((script) => scriptSamples[script] === id),
			};
		}
	}
	return result;
}
export const defaultLanguage = (family: Family) =>
	family.scripts.map((script) => scriptSamples[script]).find(Boolean) ?? 'en';
