///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Load and run the other tests.
//
///////////////////////////////////////////////////////////////////////////////

import { test as testCull } from "./Cull";
import { test as testDraw } from "./Draw";
import { test as testMultiply } from "./Multiply";
import { test as testShrinkIndices } from "./ShrinkIndices";
import { test as testVisitor } from "./Visitor";

describe ( "Visitors", function ()
{
	testVisitor();
	testMultiply();
	testCull();
	testDraw();
	testShrinkIndices();
} );
