///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Run the same tests as the browser's test page (src/index.ts), in the same
//	order, in Node with Dawn. Tests that need the page, like the ones that
//	make a canvas, skip themselves here.
//
///////////////////////////////////////////////////////////////////////////////

// This has to be first, so the library sees Dawn.
import "./setup.mjs";

// This has to be next. It checks that nothing made scene objects when the
// library and the test files were imported.
const { test: testCreationOrder } = await import ( "../src/CreationOrder" );
testCreationOrder();

// This one should be next.
await import ( "../src/Tools" );

// These can be in any order.
await import ( "../src/Algorithms" );
await import ( "../src/Arrays" );
await import ( "../src/Base" );
await import ( "../src/Builders" );
await import ( "../src/IO" );
await import ( "../src/Math" );
await import ( "../src/Projections" );
await import ( "../src/Render" );
await import ( "../src/Scene" );
await import ( "../src/Shaders" );
await import ( "../src/Textures" );
await import ( "../src/Types" );
await import ( "../src/Viewers" );
await import ( "../src/Visitors" );
