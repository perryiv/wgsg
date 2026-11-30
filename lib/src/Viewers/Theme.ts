///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	A theme decides which state each node is drawn with. This one uses each
//	node's own state, so drawing with it looks the same as drawing without
//	one. Other themes derive from it and return other states.
//
///////////////////////////////////////////////////////////////////////////////

import { Base as BaseClass } from "../Base/Base";
import type {
	Geometry,
	Group,
	IPrimitiveList,
	ProjectionNode as Projection,
	Node as SceneNode,
	Shape,
	State,
	Transform,
} from "../Scene";


///////////////////////////////////////////////////////////////////////////////
/**
 * A theme that uses each node's own state.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class Theme extends BaseClass
{
	/**
	 * Construct the class.
	 * @class
	 */
	constructor()
	{
		// Call this first.
		super();
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Viewers.Theme";
	}

	/**
	 * Get the state to use for the node.
	 * @param {SceneNode} node - The node.
	 * @returns {State | null} The node's state.
	 */
	protected getNodeState ( node: SceneNode ) : ( State | null )
	{
		return node.state;
	}

	/**
	 * Get the state to use for the group.
	 * @param {Group} group - The group.
	 * @returns {State | null} The group's state.
	 */
	public getGroupState ( group: Group ) : ( State | null )
	{
		return this.getNodeState ( group );
	}

	/**
	 * Get the state to use for the transform.
	 * @param {Transform} tr - The transform.
	 * @returns {State | null} The transform's state.
	 */
	public getTransformState ( tr: Transform ) : ( State | null )
	{
		return this.getNodeState ( tr );
	}

	/**
	 * Get the state to use for the projection.
	 * @param {Projection} proj - The projection.
	 * @returns {State | null} The projection's state.
	 */
	public getProjectionState ( proj: Projection ) : ( State | null )
	{
		return this.getNodeState ( proj );
	}

	/**
	 * Get the state to use for the geometry.
	 * @param {Geometry} geom - The geometry.
	 * @returns {State | null} The geometry's state.
	 */
	public getGeometryState ( geom: Geometry ) : ( State | null )
	{
		return this.getNodeState ( geom );
	}

	/**
	 * Get the state to use for the shape.
	 * @param {Shape} shape - The shape.
	 * @returns {State | null} The shape's state.
	 */
	public getShapeState ( shape: Shape ) : ( State | null )
	{
		return this.getNodeState ( shape );
	}

	/**
	 * Get the state to use for the given primitives.
	 * @param {Shape} shape - The shape.
	 * @param {IPrimitiveList} prims - The primitives.
	 * @returns {State | null} The primitives' state.
	 */
	public getPrimitiveListState ( shape: Shape, prims: IPrimitiveList ) : ( State | null )
	{
		void prims;
		return this.getShapeState ( shape );
	}

	/**
	 * Get the state to use for the given primitives.
	 * @param {Shape} shape - The shape.
	 * @param {GPUPrimitiveTopology} topology - The topology.
	 * @returns {State | null} The primitives' state.
	 */
	public getTopologyState ( shape: Shape, topology: GPUPrimitiveTopology ) : ( State | null )
	{
		void topology;
		return this.getShapeState ( shape );
	}
}
