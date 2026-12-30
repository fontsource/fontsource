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
		name: '0xType',
		url: 'https://github.com/sponsors/0xType?frequency=one-time',
		projects: {
			'https://github.com/0xType/0xProto': ['0xproto'],
		},
	},
	{
		name: 'Ahmed Hatem',
		url: 'https://github.com/sponsors/ahatem?frequency=one-time',
		projects: {
			'https://github.com/ahatem/IoskeleyMono': ['ioskeley-mono'],
		},
	},
	{
		name: 'Arrow Type',
		url: 'https://github.com/sponsors/arrowtype?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/recursive': ['recursive'],
		},
	},
	// https://randommaerks.github.io/ invites donations for the designer’s free fonts.
	{
		name: 'Bao Nguyen',
		url: 'https://paypal.me/randommaerks',
		projects: {
			'https://github.com/RandomMaerks/Accent-Mono': ['accent-mono'],
			'https://github.com/RandomMaerks/Overused-Grotesk': ['overused-grotesk'],
			'https://github.com/RandomMaerks/Slanter': ['slanter'],
		},
	},
	// https://www.brailleinstitute.org/freefont/ invites gifts to the institute, not a specific font.
	{
		name: 'Braille Institute',
		url: 'https://www.brailleinstitute.org/give/',
		projects: {
			'https://github.com/googlefonts/atkinson-hyperlegible': [
				'atkinson-hyperlegible',
			],
			'https://github.com/googlefonts/atkinson-hyperlegible-next': [
				'atkinson-hyperlegible-next',
			],
			'https://github.com/googlefonts/atkinson-hyperlegible-next-mono': [
				'atkinson-hyperlegible-mono',
			],
		},
	},
	// https://zi-hi.com/ lists these projects together in the donation appeal.
	{
		name: 'But Ko',
		url: 'https://p.ecpay.com.tw/930AED7',
		projects: {
			'https://github.com/ButTaiwan/bpmfvs': [
				'bpmf-huninn',
				'bpmf-iansui',
				'bpmf-zihi-kai-std',
			],
			'https://github.com/ButTaiwan/genryu-font': ['genryumin2-jp'],
			'https://github.com/ButTaiwan/genseki-font': [
				'gensekigothic2-jp',
				'gensekigothic2-tc',
				'gensekigothic2-tw',
			],
			'https://github.com/ButTaiwan/gensen-font': [
				'gensenrounded2-jp',
				'gensenrounded2-tc',
			],
			'https://github.com/ButTaiwan/genwan-font': ['genwanmin2-jp'],
			'https://github.com/ButTaiwan/genyo-font': [
				'genkimin2-jp',
				'genkimin2-tc',
				'genkimin2-tw',
				'genyomin2-jp',
				'genyomin2-pjp',
				'genyomin2-tc',
				'genyomin2-tw',
			],
			'https://github.com/ButTaiwan/genyog-font': [
				'genkigothic2-jp',
				'genkigothic2-tc',
				'genkigothic2-tw',
				'genyogothic2-jp',
				'genyogothic2-pjp',
				'genyogothic2-tc',
				'genyogothic2-tw',
			],
			'https://github.com/googlefonts/iansui': ['iansui'],
		},
	},
	{
		name: 'Carl J. Kurtz',
		url: 'https://github.com/sponsors/CarlJKurtz?frequency=one-time',
		projects: {
			'https://github.com/CarlJKurtz/st.martin': ['st-martin'],
		},
	},
	{
		name: 'Chris Simpson',
		url: 'https://github.com/sponsors/chrismsimpson?frequency=one-time',
		projects: {
			'https://github.com/dw5/Metropolis': ['metropolis'],
		},
	},
	{
		name: 'Chris Swithinbank',
		url: 'https://github.com/sponsors/delucis?frequency=one-time',
		projects: {
			'https://github.com/delucis/avara-variable': ['avara-variable'],
		},
	},
	{
		name: 'Corey Hu',
		url: 'https://github.com/sponsors/coreyhu?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/Urbanist': ['urbanist'],
		},
	},
	{
		name: 'cormullion',
		url: 'https://buymeacoffee.com/cormullion',
		projects: {
			'https://github.com/cormullion/juliamono': ['juliamono'],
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
	{
		name: 'Eana Hufwe',
		url: 'https://github.com/sponsors/blueset?frequency=one-time',
		projects: {
			'https://github.com/blueset/oare-sans': ['oare-sans'],
		},
	},
	{
		name: 'Eigil Nikolajsen',
		url: 'https://www.buymeacoffee.com/eigilnikolajsen',
		projects: {
			'https://github.com/eigilnikolajsen/commit-mono': ['commit-mono'],
		},
	},
	{
		name: 'Haru',
		url: 'https://buymeacoffee.com/haru.dev',
		projects: {
			'https://github.com/haru0416-dev/pancake-mono': [
				'pancake-mono',
				'pancake-sans',
			],
		},
	},
	{
		name: 'Helena Zhang',
		url: 'https://buymeacoffee.com/helenazhang',
		projects: {
			'https://github.com/rektdeckard/departure-mono': ['departure-mono'],
		},
	},
	{
		name: 'Isa Ozler',
		url: 'https://github.com/sponsors/isaozler?frequency=one-time',
		projects: {
			'https://github.com/isaozler/kode-mono': ['kode-mono'],
		},
	},
	{
		name: 'Ivo Dolenc',
		url: 'https://paypal.me/ivodolenc',
		projects: {
			'https://github.com/ivodolenc/aspekta': ['aspekta'],
		},
	},
	{
		name: 'Jacob Perez',
		url: 'https://github.com/sponsors/jacobxperez?frequency=one-time',
		projects: {
			'https://github.com/jacobxperez/lexica-ultralegible': [
				'lexica-ultralegible',
			],
		},
	},
	{
		name: 'Jordan Newell',
		url: 'https://github.com/sponsors/JordanNewell?frequency=one-time',
		projects: {
			'https://github.com/newellink/newell-typeface': ['newell'],
		},
	},
	// jz5 invites support for Japanese font revivals and credits this work at https://fonts.pronama.jp/posts/tridecaseg-drop.
	{
		name: 'jz5',
		url: 'https://github.com/sponsors/jz5?frequency=one-time',
		projects: {
			'https://github.com/jz5/fonts-kurodenwadial': ['kurodenwa-dial'],
			'https://github.com/jz5/fonts-tridecaseg-drop': ['tridecaseg-drop'],
		},
	},
	{
		name: 'Kil Hyung-jin',
		url: 'https://github.com/sponsors/orioncactus?frequency=one-time',
		projects: {
			'https://github.com/orioncactus/pretendard': [
				'pretendard-gov',
				'pretendard-jp',
				'pretendard-std',
				'pretendard',
			],
		},
	},
	{
		name: 'Kirk Lin',
		url: 'https://github.com/sponsors/kirklin?frequency=one-time',
		projects: {
			'https://github.com/kirklin/kirk-mono': ['kirk-mono'],
		},
	},
	{
		name: 'Květoslav Bartoš',
		url: 'https://github.com/sponsors/mightybart?frequency=one-time',
		projects: {
			'https://github.com/floriankarsten/space-grotesk': ['space-grotesk'],
		},
	},
	// Support Project: https://fonts.floriankarsten.com/montagu-slab
	{
		name: 'Květoslav Bartoš',
		url: 'https://www.paypal.com/paypalme/kvetoslavbartos',
		projects: {
			'https://github.com/googlefonts/montagu-slab': ['montagu-slab'],
		},
	},
	{
		name: 'Lee Minseo',
		url: 'https://github.com/sponsors/quiple?frequency=one-time',
		projects: {
			'https://github.com/quiple/galmuri': [
				'galmuri-mono11',
				'galmuri-mono7',
				'galmuri-mono9',
				'galmuri11',
				'galmuri14',
				'galmuri7',
				'galmuri9',
			],
		},
	},
	// The author links both donations and the font catalog at https://github.com/lxgw.
	{
		name: 'LXGW',
		url: 'https://github.com/lxgw/lxgw/blob/main/Donate.md#欢迎通过以下方式进行打赏赞助',
		projects: {
			'https://github.com/googlefonts/LxgwMarkerGothic': ['lxgw-marker-gothic'],
			'https://github.com/googlefonts/LxgwWenkaiTC': [
				'lxgw-wenkai-mono-tc',
				'lxgw-wenkai-tc',
			],
			'https://github.com/lxgw/LxgwWenKai': ['lxgw-wenkai'],
			'https://github.com/lxgw/LxgwWenkaiKR': [
				'lxgw-wenkai-kr',
				'lxgw-wenkai-mono-kr',
			],
			'https://github.com/lxgw/SlabMod': ['slabmod'],
			'https://github.com/lxgw/kose-font': ['xiaolai-mono', 'xiaolai'],
		},
	},
	{
		name: 'Michael Chris Lopez',
		url: 'https://github.com/sponsors/mcchrish?frequency=one-time',
		projects: {
			'https://github.com/zenbones-theme/zenbones-mono': ['zenbones-mono'],
		},
	},
	{
		name: 'Nico Verbruggen',
		url: 'https://github.com/sponsors/nicoverbruggen?frequency=one-time',
		projects: {
			'https://github.com/nicoverbruggen/libron': ['libron'],
		},
	},
	{
		name: 'NightFurySL2001',
		url: 'https://paypal.me/nightfurysl2001',
		projects: {
			'https://github.com/NightFurySL2001/WD-XL-font': [
				'wdxl-lubrifont-jp-n',
				'wdxl-lubrifont-sc',
				'wdxl-lubrifont-tc',
			],
		},
	},
	{
		name: 'Noir Blanc Rouge',
		url: 'https://github.com/sponsors/noirblancrouge?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/YoungSerif': ['young-serif'],
			'https://github.com/noirblancrouge/Beon': ['beon'],
			'https://github.com/noirblancrouge/Formera': ['formera'],
			'https://github.com/noirblancrouge/LibertineSuper': ['libertine-super'],
			'https://github.com/noirblancrouge/LilGrotesk': ['lil-grotesk'],
			'https://github.com/noirblancrouge/Nemoy': ['nemoy'],
			'https://github.com/noirblancrouge/Panamera': ['panamera'],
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
	{
		name: 'Pathum Egodawatta',
		url: 'https://buymeacoffee.com/pathumego',
		projects: {
			'https://github.com/googlefonts/maname-font': ['maname'],
		},
	},
	{
		name: 'Planet Renox',
		url: 'https://github.com/sponsors/multipleof4?frequency=one-time',
		projects: {
			'https://github.com/PlanetRenox/MonostainFont': ['monostain'],
		},
	},
	// The sponsor page names all three projects.
	{
		name: 'Production Type',
		url: 'https://github.com/sponsors/productiontype?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/Georama': ['georama'],
			'https://github.com/googlefonts/Newsreader': ['newsreader'],
			'https://github.com/productiontype/Spectral': ['spectral-sc', 'spectral'],
		},
	},
	{
		name: 'Protesilaos Stavrou',
		url: 'https://github.com/sponsors/protesilaos?frequency=one-time',
		projects: {
			'https://github.com/protesilaos/aporetic': [
				'aporetic-sans-mono',
				'aporetic-sans',
				'aporetic-serif-mono',
				'aporetic-serif',
			],
		},
	},
	// The sponsor page explicitly covers the Inter family, not third-party derivatives.
	{
		name: 'Rasmus Andersson',
		url: 'https://github.com/sponsors/rsms?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/inter': ['inter'],
			'https://github.com/rsms/inter-gf-tight': ['inter-tight'],
		},
	},
	{
		name: 'Rastislav Vašička',
		url: 'https://github.com/sponsors/rastislavcore?frequency=one-time',
		projects: {
			'https://github.com/rastislavcore/zephirum': ['zephirum'],
		},
	},
	// The upstream maintainer’s sponsor page explicitly names Victor Mono.
	{
		name: 'Rune Bjørnerås',
		url: 'https://github.com/sponsors/rubjo?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/victor-mono-font': ['victor-mono'],
		},
	},
	{
		name: 'Shravan Goswami',
		url: 'https://github.com/sponsors/shravanngoswamii?frequency=one-time',
		projects: {
			'https://github.com/chaosmos-studio/darn': ['darn-display', 'darn-text'],
			'https://github.com/chaosmos-studio/threadline': [
				'threadline-applique',
				'threadline-chain',
				'threadline-plain',
				'threadline-running',
				'threadline-satin',
				'threadline-woven',
			],
		},
	},
	// Writing Systems Technology: https://software.sil.org/gentium/
	{
		name: 'SIL Global',
		url: 'https://give.sil.org/campaign/725115/donate',
		projects: {
			'https://github.com/googlefonts/font-abyssinica': ['abyssinica-sil'],
			'https://github.com/googlefonts/font-akatab': ['akatab', 'tirra'],
			'https://github.com/googlefonts/font-alkalami': ['alkalami'],
			'https://github.com/googlefonts/font-andika': ['andika'],
			'https://github.com/googlefonts/font-annapurna': ['annapurna-sil'],
			'https://github.com/googlefonts/font-charis': ['charis-sil'],
			'https://github.com/googlefonts/font-harmattan': ['harmattan'],
			'https://github.com/googlefonts/font-lateef': ['lateef'],
			'https://github.com/googlefonts/font-lisu-bosa': ['lisu-bosa'],
			'https://github.com/googlefonts/font-ruwudu': ['ruwudu'],
			'https://github.com/silnrsi/font-bjcree': ['bj-cree', 'bjcree'],
			'https://github.com/silnrsi/font-charis': ['charis'],
			'https://github.com/silnrsi/font-doulos': ['doulos-sil'],
			'https://github.com/silnrsi/font-gentium': [
				'gentium-book',
				'gentium',
				'gentium-book-plus',
				'gentium-plus',
			],
			'https://github.com/silnrsi/font-idiqlat': ['idiqlat'],
			'https://github.com/silnrsi/font-kanchenjunga': ['kanchenjunga'],
			'https://github.com/silnrsi/font-kayphodu': ['kay-pho-du'],
			'https://github.com/silnrsi/font-kedebideri': ['kedebideri'],
			'https://github.com/silnrsi/font-padauk': ['padauk'],
			'https://github.com/silnrsi/font-ramsina': ['ramsina'],
			'https://github.com/silnrsi/font-scheherazade': ['scheherazade-new'],
			'https://github.com/silnrsi/font-taiheritagepro': ['tai-heritage-pro'],
		},
	},
	// These families link to Language Technology instead: https://software.sil.org/daibanna/
	{
		name: 'SIL Global',
		url: 'https://give.sil.org/LangTech',
		projects: {
			'https://github.com/googlefonts/font-daibannasil': ['dai-banna-sil'],
			'https://github.com/googlefonts/font-mingzat': ['mingzat'],
			'https://github.com/silnrsi/font-namdhinggo': ['namdhinggo'],
			'https://github.com/silnrsi/font-narnoor': ['narnoor'],
			'https://github.com/silnrsi/font-nuosu': ['nuosu-sil'],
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
	// Both official typeface pages link directly to the designer’s tip jar.
	{
		name: 'Sora Sagano',
		url: 'https://www.buymeacoffee.com/sorasagano',
		projects: {
			'https://dotcolon.net/fonts/aileron/': ['aileron'],
			'https://dotcolon.net/fonts/nacelle/': ['nacelle'],
		},
	},
	{
		name: 'Stefan Peev',
		url: 'https://github.com/sponsors/StefanPeev?frequency=one-time',
		projects: {
			'https://github.com/StefanPeev/Emine': ['emine'],
			'https://github.com/StefanPeev/Perun': ['perun'],
			'https://github.com/StefanPeev/Terminalia': ['terminalia'],
		},
	},
	{
		name: 'Stephan Ahlf',
		url: 'https://s-a.github.io/donate/',
		projects: {
			'https://github.com/s-a/digital-numbers-font': ['digital-numbers'],
		},
	},
	{
		name: 'Subframe7536',
		url: 'https://buymeacoffee.com/subframe753',
		projects: {
			'https://github.com/subframe7536/maple-font': ['maple-mono'],
		},
	},
	// The designer invites support for Khmer fonts at https://www.suonmaysophanith.com/.
	{
		name: 'Suon May Sophanith',
		url: 'https://www.suonmaysophanith.com/p/blog-page.html',
		projects: {
			'https://github.com/googlefonts/KonKhmer_SleokChher': [
				'konkhmer-sleokchher',
			],
		},
	},
	{
		name: 'TakWolf',
		url: 'https://paypal.me/takwolf',
		projects: {
			'https://github.com/TakWolf/ark-pixel-font': [
				'ark-pixel-10px-mono-ja',
				'ark-pixel-10px-mono-latin',
				'ark-pixel-10px-prop-ja',
				'ark-pixel-10px-prop-latin',
				'ark-pixel-12px-mono-ja',
				'ark-pixel-12px-mono-latin',
				'ark-pixel-12px-mono-zh-hans',
				'ark-pixel-12px-mono-zh-hant',
				'ark-pixel-12px-mono-zh-hk',
				'ark-pixel-12px-mono-zh-tw',
				'ark-pixel-12px-prop-ja',
				'ark-pixel-12px-prop-latin',
				'ark-pixel-12px-prop-zh-hans',
				'ark-pixel-12px-prop-zh-hant',
			],
			'https://github.com/TakWolf/fusion-pixel-font': [
				'fusion-pixel-10px-monospaced-jp',
				'fusion-pixel-10px-monospaced-kr',
				'fusion-pixel-10px-monospaced-sc',
				'fusion-pixel-10px-monospaced-tc',
				'fusion-pixel-10px-proportional-jp',
				'fusion-pixel-10px-proportional-kr',
				'fusion-pixel-10px-proportional-sc',
				'fusion-pixel-10px-proportional-tc',
				'fusion-pixel-12px-monospaced-jp',
				'fusion-pixel-12px-monospaced-kr',
				'fusion-pixel-12px-monospaced-sc',
				'fusion-pixel-12px-monospaced-tc',
				'fusion-pixel-12px-proportional-jp',
				'fusion-pixel-12px-proportional-kr',
				'fusion-pixel-12px-proportional-sc',
				'fusion-pixel-12px-proportional-tc',
				'fusion-pixel-8px-monospaced-jp',
				'fusion-pixel-8px-monospaced-kr',
				'fusion-pixel-8px-monospaced-sc',
				'fusion-pixel-8px-monospaced-tc',
				'fusion-pixel-8px-proportional-jp',
				'fusion-pixel-8px-proportional-kr',
				'fusion-pixel-8px-proportional-sc',
				'fusion-pixel-8px-proportional-tc',
			],
			'https://github.com/TakWolf/jelly-pixel-font': [
				'jelly-pixel-12px-mono-ja',
				'jelly-pixel-12px-mono-latin',
				'jelly-pixel-12px-prop-latin',
			],
			'https://github.com/TakWolf/retro-pixel-font': [
				'retro-pixel-arcade',
				'retro-pixel-cute-mono',
				'retro-pixel-cute-prop',
				'retro-pixel-petty-5h',
				'retro-pixel-petty-5x5',
				'retro-pixel-thick',
			],
		},
	},
	{
		name: 'Tamcy',
		url: 'https://www.paypal.me/tamcyhk',
		projects: {
			'https://github.com/chiron-fonts/chiron-sung-hk': ['chiron-sung-hk'],
			'https://github.com/googlefonts/chiron-go-round-tc': [
				'chiron-goround-tc',
			],
			'https://github.com/googlefonts/chiron-hei-hk': ['chiron-hei-hk'],
		},
	},
	// The sponsor page also names Blackout, Ostrich Sans and Knewave.
	{
		name: 'Tyler Finck',
		url: 'https://github.com/sponsors/sursly?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/knewave': ['knewave'],
			'https://github.com/googlefonts/league-spartan': ['league-spartan'],
			'https://github.com/googlefonts/sono': ['sono'],
			'https://github.com/sursly/didactic': ['didactic'],
			'https://github.com/sursly/katahdin': ['katahdin-round'],
			'https://github.com/theleagueof/blackout': [
				'blackout-midnight',
				'blackout-sunrise',
				'blackout-two-am',
			],
			'https://github.com/theleagueof/league-mono': ['league-mono'],
			'https://github.com/theleagueof/ostrich-sans': ['ostrich-sans'],
		},
	},
	{
		name: 'Valerio Brotto',
		url: 'https://www.paypal.me/vlrntype',
		projects: {
			'https://github.com/silverblurtype/abstante': ['abstante'],
			'https://github.com/silverblurtype/bladerounded': ['blade-rounded'],
			'https://github.com/silverblurtype/elounda': ['elounda'],
			'https://github.com/silverblurtype/skateblade': ['skate-blade'],
		},
	},
	// The upstream sponsor page names Advent Pro.
	{
		name: 'VivaRado',
		url: 'https://github.com/sponsors/VivaRado?frequency=one-time',
		projects: {
			'https://github.com/googlefonts/Advent': ['advent-pro'],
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
