///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test the theme.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import {
	Geometry,
	Group,
	ProjectionNode,
	SphereNode,
	State,
	Transform,
} from "../../../lib/src/Scene";
import { Theme } from "../../../lib/src/Viewers/Theme";


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Theme", function ()
	{
		it ( "Should use each node's own state", function ()
		{
			const theme = new Theme();
			const group = new Group();
			const tr = new Transform();
			const proj = new ProjectionNode();
			const geom = new Geometry();
			const sphere = new SphereNode();
			const states = [ new State(), new State(), new State(), new State(), new State() ];
			group.state = states[0];
			tr.state = states[1];
			proj.state = states[2];
			geom.state = states[3];
			sphere.state = states[4];

			expect ( theme.getGroupState ( group ) ).to.equal ( states[0] );
			expect ( theme.getTransformState ( tr ) ).to.equal ( states[1] );
			expect ( theme.getProjectionState ( proj ) ).to.equal ( states[2] );
			expect ( theme.getGeometryState ( geom ) ).to.equal ( states[3] );
			expect ( theme.getShapeState ( sphere ) ).to.equal ( states[4] );
		} );

		it ( "Should give null for a node without a state", function ()
		{
			const theme = new Theme();
			expect ( theme.getGroupState ( new Group() ) ).to.be.null;
			expect ( theme.getTransformState ( new Transform() ) ).to.be.null;
			expect ( theme.getProjectionState ( new ProjectionNode() ) ).to.be.null;
			expect ( theme.getGeometryState ( new Geometry() ) ).to.be.null;
			expect ( theme.getShapeState ( new SphereNode() ) ).to.be.null;
		} );

		it ( "Should let a derived theme change the state of every node in one place", function ()
		{
			const other = new State();
			class OneState extends Theme
			{
				protected override getNodeState() : State
				{
					return other;
				}
			}
			const theme = new OneState();
			const group = new Group();
			group.state = new State();

			expect ( theme.getGroupState ( group ) ).to.equal ( other );
			expect ( theme.getTransformState ( new Transform() ) ).to.equal ( other );
			expect ( theme.getProjectionState ( new ProjectionNode() ) ).to.equal ( other );
			expect ( theme.getGeometryState ( new Geometry() ) ).to.equal ( other );
			expect ( theme.getShapeState ( new SphereNode() ) ).to.equal ( other );
		} );

		it ( "Should have its class name", function ()
		{
			expect ( new Theme().type ).to.equal ( "Viewers.Theme" );
		} );
	} );
}
