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

import { test as testFrameMeasurement } from "./FrameMeasurement";
import { test as testFrameTimes } from "./FrameTimes";
import { test as testInteraction } from "./Interaction";
import { test as testSurface } from "./Surface";
import { test as testTheme } from "./Theme";
import { test as testViewer } from "./Viewer";

describe ( "Viewers", function ()
{
	testFrameMeasurement();
	testFrameTimes();
	testSurface();
	testTheme();
	testViewer();
	testInteraction();
} );
