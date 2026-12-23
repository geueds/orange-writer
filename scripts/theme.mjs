// Packs theme/ as a VSIX. The app ships the package itself and reads it like any installed theme.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { strToU8, zipSync } from 'fflate';

const escape = text => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);

export function packTheme(dest) {
	const read = file => readFileSync('theme/' + file);
	const { name, displayName, description, version, publisher, engines, categories, keywords, contributes } = JSON.parse(read('package.json'));
	const manifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
	<Metadata>
		<Identity Language="pt-BR" Id="${escape(name)}" Version="${escape(version)}" Publisher="${escape(publisher)}"/>
		<DisplayName>${escape(displayName)}</DisplayName>
		<Description xml:space="preserve">${escape(description)}</Description>
		<Tags>${escape(['theme', 'color-theme', ...keywords].join(','))}</Tags>
		<Categories>${escape(categories.join(','))}</Categories>
		<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${escape(engines.vscode)}"/></Properties>
		<Icon>extension/icon.png</Icon>
	</Metadata>
	<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
	<Dependencies/>
	<Assets>
		<Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
		<Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
		<Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true"/>
	</Assets>
</PackageManifest>
`;
	const types = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>
`;
	const files = { 'extension.vsixmanifest': strToU8(manifest), '[Content_Types].xml': strToU8(types), 'extension/icon.png': readFileSync('src/icons/icone.png') };
	for (const file of ['package.json', 'README.md', ...contributes.themes.map(theme => theme.path.replace(/^\.\//, ''))]) files['extension/' + file] = read(file);
	mkdirSync(dirname(dest), { recursive: true });
	// A fixed date gives the same package for the same colors.
	writeFileSync(dest, zipSync(files, { mtime: new Date(2026, 0, 1) }));
}
