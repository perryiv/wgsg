///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Bundle the tests into one file that Node can run with Dawn. Run it from
//	the tests folder. The shaders' WGSL files are put in as text, the way
//	Vite does with "?raw". It's a developer build, which keeps performance
//	info, like the app's.
//
///////////////////////////////////////////////////////////////////////////////

import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;

// Load "file.wgsl?raw" as the file's text.
const raw = {
	name: "raw",
	setup ( build )
	{
		build.onResolve ( { filter: /\?raw$/ }, ( args ) => ( {
			path: path.resolve ( args.resolveDir, args.path.replace ( /\?raw$/, "" ) ),
			namespace: "raw",
		} ) );
		build.onLoad ( { filter: /.*/, namespace: "raw" }, ( args ) => ( {
			contents: `export default ${ JSON.stringify ( fs.readFileSync ( args.path, "utf8" ) ) }`,
			loader: "js",
		} ) );
	}
};

await esbuild.build ( {
	entryPoints: [ path.join ( here, "entry.ts" ) ],
	outfile: path.join ( here, "bundle.mjs" ),
	bundle: true,
	format: "esm",
	platform: "node",
	plugins: [ raw ],
	logLevel: "warning",
	define: {
		"import.meta.env": JSON.stringify ( {
			DEV: true,
			PROD: false,
			MODE: "development",
			VITE_KEEP_PERFORMANCE_INFO: "true",
		} ),
	},
	external: [ "webgpu" ],
} );
