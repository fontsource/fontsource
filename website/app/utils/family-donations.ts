import type { FontPageMetadata } from './font-package';

// A repository can host unrelated families, and a fork can share designer
// credits. Only show an approved recipient when both the source and ID match.
// Unless noted, the project publishes the link in its funding links or README.
const donations: {
	name: string;
	url: string;
	projects: Record<string, string[]>;
}[] = [
	{
		name: 'Arrow Type',
		url: 'https://github.com/sponsors/arrowtype?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/recursive': ['recursive'],
		},
	},
	// https://www.cyreal.org/fonts/ and https://www.cyreal.org/ credit the foundry’s work on Rubik, Mulish and Nunito. Rubik One is a separate design.
	{
		name: 'Cyreal',
		url: 'https://opencollective.com/cyreal',
		projects: {
			'https://github.com/cyrealtype/Amethysta': ['amethysta'],
			'https://github.com/cyrealtype/Bonbon': ['bonbon'],
			'https://github.com/cyrealtype/Federant': ['federant'],
			'https://github.com/cyrealtype/Federo': ['federo'],
			'https://github.com/cyrealtype/Iceland': ['iceland'],
			'https://github.com/cyrealtype/Jacques-Francois': ['jacques-francois'],
			'https://github.com/cyrealtype/Jacques-Francois-Shadow': [
				'jacques-francois-shadow',
			],
			'https://github.com/cyrealtype/Rationale': ['rationale'],
			'https://github.com/cyrealtype/Sirin-Stencil': ['sirin-stencil'],
			'https://github.com/cyrealtype/Sumana': ['sumana'],
			'https://github.com/cyrealtype/Vidaloka': ['vidaloka'],
			'https://github.com/googlefonts/Adamina': ['adamina'],
			'https://github.com/googlefonts/Alice': ['alice'],
			'https://github.com/googlefonts/Alike': ['alike'],
			'https://github.com/googlefonts/Alike-Angular': ['alike-angular'],
			'https://github.com/googlefonts/Artifika': ['artifika'],
			'https://github.com/googlefonts/Aubrey': ['aubrey'],
			'https://github.com/googlefonts/baumans': ['baumans'],
			'https://github.com/googlefonts/Brawler': ['brawler'],
			'https://github.com/googlefonts/didact-gothic': ['didact-gothic'],
			'https://github.com/googlefonts/junge': ['junge'],
			'https://github.com/googlefonts/Lora-Cyrillic': ['lora'],
			'https://github.com/googlefonts/Marko-One': ['marko-one'],
			'https://github.com/googlefonts/Marmelad-Cyrillic': ['marmelad'],
			'https://github.com/googlefonts/metropolitan-line': ['metropolitan-line'],
			'https://github.com/googlefonts/mulish': ['mulish'],
			'https://github.com/googlefonts/nunito': ['nunito'],
			'https://github.com/googlefonts/OswaldFont': ['oswald'],
			'https://github.com/googlefonts/Podkova': ['podkova'],
			'https://github.com/googlefonts/Prata': ['prata'],
			'https://github.com/googlefonts/rubik': ['rubik'],
			'https://github.com/googlefonts/volkhov': ['volkhov'],
			'https://github.com/googlefonts/Wire-One': ['wire-one'],
			'https://github.com/librefonts/iceberg': ['iceberg'],
			'https://github.com/ossobuffo/jura': ['jura'],
		},
	},
	// Provided directly by Omnibus-Type for its families.
	{
		name: 'Omnibus-Type',
		url: 'https://www.paypal.me/OmnibusType',
		projects: {
			'https://github.com/googlefonts/Archivo': ['archivo'],
			'https://github.com/googlefonts/ArchivoBlack': ['archivo-black'],
			'https://github.com/googlefonts/ArchivoNarrow': ['archivo-narrow'],
			'https://github.com/googlefonts/Bahiana': ['bahiana', 'bahianita'],
			'https://github.com/googlefonts/Ballet': ['ballet'],
			'https://github.com/googlefonts/Barrio': ['barriecito', 'barrio'],
			'https://github.com/googlefonts/Chivo': ['chivo-mono', 'chivo'],
			'https://github.com/googlefonts/Faustina': ['faustina'],
			'https://github.com/googlefonts/Grenze': ['grenze'],
			'https://github.com/googlefonts/Grenze-Gotisch': ['grenze-gotisch'],
			'https://github.com/googlefonts/Jaldi': ['jaldi'],
			'https://github.com/googlefonts/Labrada': ['labrada'],
			'https://github.com/googlefonts/Manuale': ['manuale'],
			'https://github.com/googlefonts/MuseoModerno': ['museomoderno'],
			'https://github.com/googlefonts/Rosario': ['rosario'],
			'https://github.com/googlefonts/Saira': [
				'saira-condensed',
				'saira-extra-condensed',
				'saira-semi-condensed',
				'saira-stencil-one',
				'saira',
			],
			'https://github.com/googlefonts/Sansita-Swashed': ['sansita-swashed'],
			'https://github.com/googlefonts/sansitaone': ['sansita-one'],
			'https://github.com/googlefonts/Texturina': ['texturina'],
			'https://github.com/Omnibus-Type/Asap': ['asap-condensed', 'asap'],
			'https://github.com/Omnibus-Type/Asap_Sharp': ['asap-sharp'],
			'https://github.com/Omnibus-Type/PragatiNarrow': ['pragati-narrow'],
			'https://github.com/Omnibus-Type/Saira_Stencil': ['saira-stencil'],
			'https://github.com/Omnibus-Type/Sansita': ['sansita'],
			'https://github.com/Omnibus-Type/Truculenta': ['truculenta'],
			'https://github.com/Omnibus-Type/Unna': ['unna'],
		},
	},
	// The initiative funds its Church Slavonic projects through GitHub Sponsors.
	{
		name: 'Slavonic Computing Initiative',
		url: 'https://github.com/sponsors/slavonic?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/Monomakh': ['monomakh'],
			'https://github.com/googlefonts/Pochaevsk': ['pochaevsk'],
			'https://github.com/googlefonts/Ponomar': ['ponomar'],
			'https://github.com/googlefonts/Shafarik': ['shafarik'],
			'https://github.com/googlefonts/Triodion': ['triodion'],
			'https://github.com/slavonic/Acathist': ['acathist'],
			'https://github.com/slavonic/Cathisma': ['cathisma'],
			'https://github.com/slavonic/Indiction': ['indiction'],
			'https://github.com/slavonic/Oglavie': ['oglavie'],
			'https://github.com/slavonic/Pomorsky': ['pomorsky'],
			'https://github.com/slavonic/Shaidur': ['shaidur'],
			'https://github.com/slavonic/Vertograd': ['vertograd'],
			'https://github.com/slavonic/Vilnius': ['vilnius'],
			'https://github.com/slavonic/Voskresensky': ['voskresensky'],
		},
	},
];

export function withFamilyDonation(
	metadata: FontPageMetadata,
	repository: string | undefined,
): FontPageMetadata {
	const match =
		repository &&
		donations.find(({ projects }) =>
			projects[repository]?.includes(metadata.id),
		);
	if (!match) {
		return metadata;
	}
	const { name, url } = match;
	return { ...metadata, donation: { name, url } };
}
