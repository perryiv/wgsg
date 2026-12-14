///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Viewer component.
//
///////////////////////////////////////////////////////////////////////////////

import { getSampleScene, SAMPLE_SCENES } from "../Tools";
import { OpenFileButton } from "./OpenFile";
import { panelBackground } from "./Theme";
import { modelNames, useViewerPalette, useViewerStore } from "../State";
import CloseIcon from "@mui/icons-material/Close";
import {
	IconButton,
	LinearProgress,
	Paper,
	useMediaQuery,
} from "@mui/material";
import {
	DragEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	buildBoundingBoxes,
	Cancelled,
	clampNumber,
	ColorTool,
	CullFace,
	Device,
	getNextId,
	getReader,
	Grid,
	Viewer as InternalViewer,
	Reader,
	Node as SceneNode,
	showTriangleEdges,
	throttle,
	TwoSidedLight,
} from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	Types for the viewer props.
//
///////////////////////////////////////////////////////////////////////////////

export interface IViewerProps extends React.HTMLAttributes < HTMLDivElement >
{
	viewerId: string;
}


///////////////////////////////////////////////////////////////////////////////
//
//	For debugging.
//
///////////////////////////////////////////////////////////////////////////////

let componentRenderCount = 0;


///////////////////////////////////////////////////////////////////////////////
//
//	The cull mode of each cull face attribute before the "Cull back faces"
//	button changed it, so that it can be put back.
//
///////////////////////////////////////////////////////////////////////////////

const originalCullModes = new WeakMap < CullFace, GPUCullMode > ();


///////////////////////////////////////////////////////////////////////////////
/**
 * Turn two-sided lighting on or off for the states in the scene that have
 * the two-sided light attribute.
 * @param {SceneNode} scene - The scene.
 * @param {boolean} on - Whether to light both sides.
 */
///////////////////////////////////////////////////////////////////////////////

const setTwoSidedLighting = ( scene: SceneNode, on: boolean ) : void =>
{
	const type = TwoSidedLight.getClassName();
	scene.traverse ( ( node: SceneNode ) =>
	{
		const twoSidedLight = node.state?.getAttribute ( type );
		if ( twoSidedLight instanceof TwoSidedLight )
		{
			twoSidedLight.value = on;
		}
	} );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Turn culling of the back faces on or off in the scene. Only the culling
 * that was originally of the back faces changes. Culling of the front faces,
 * which draws the back faces of a semi-transparent shape first, stays as it
 * is.
 * @param {SceneNode} scene - The scene.
 * @param {boolean} on - Whether to cull the back faces.
 */
///////////////////////////////////////////////////////////////////////////////

const setCullBackFaces = ( scene: SceneNode, on: boolean ) : void =>
{
	const type = CullFace.getClassName();
	scene.traverse ( ( node: SceneNode ) =>
	{
		const cullFace = node.state?.getAttribute ( type );
		if ( cullFace instanceof CullFace )
		{
			if ( !originalCullModes.has ( cullFace ) )
			{
				originalCullModes.set ( cullFace, cullFace.mode );
			}
			if ( "back" === originalCullModes.get ( cullFace ) )
			{
				cullFace.mode = ( on ? "back" : "none" );
			}
		}
	} );
};


///////////////////////////////////////////////////////////////////////////////
//
//	Viewer component.
//
///////////////////////////////////////////////////////////////////////////////

export function Viewer ( { viewerId, style, ...rest }: IViewerProps )
{
	// Get the state.
	const [ boxesScene, setBoxesScene ] = useState < SceneNode | null > ( null );
	const [ hasModel, setHasModel ] = useState ( false );
	const [ hintClosed, setHintClosed ] = useState ( false );
	const [ id, ] = useState < number > ( getNextId ( "Viewer Component" ) );
	const [ progress, setProgress ] = useState < number > ( 0 );
	const canvas = useRef < HTMLCanvasElement | null > ( null );
	const loader = useRef < Reader > ( null );
	const clearOpenRequest  = useViewerStore ( ( store ) => store.clearOpenRequest );
	const clearSceneRequest = useViewerStore ( ( store ) => store.clearSceneRequest );
	const createViewerState = useViewerStore ( ( store ) => store.createViewerState );
	const openRequest       = useViewerStore ( ( store ) => store.openRequest );
	const sceneRequest      = useViewerStore ( ( store ) => store.sceneRequest );
	const setCurrentViewer  = useViewerStore ( ( store ) => store.setCurrentViewer );
	const setViewerState    = useViewerStore ( ( store ) => store.setViewerState );
	const viewerStates      = useViewerStore ( ( store ) => store.viewers );
	const finePointer = useMediaQuery ( "(pointer: fine)" );
	const viewerPalette = useViewerPalette();

	//
	// Get the viewer, which may be null.
	//
	const viewer = useMemo ( (): ( InternalViewer | null ) =>
	{
		if ( viewerId )
		{
			const state = viewerStates.get ( viewerId );
			if ( state )
			{
				return ( state.viewer );
			}
		}
		return null;
	}, [
		viewerId,
		viewerStates,
	] );

	//
	// Get the viewer state.
	//
	const { boxesVisible, cullBackFaces, edgesVisible, twoSidedLighting } = useMemo ( () =>
	{
		const state = viewerStates.get ( viewerId );
		return ( state ?? createViewerState() );
	}, [
		createViewerState,
		viewerId,
		viewerStates,
	] );

	//
	// Are we the current viewer?
	//
	// const isCurrentViewer = useMemo ( () =>
	// {
	// 	const currentViewerId = getCurrentViewer();
	// 	if ( currentViewerId )
	// 	{
	// 		return ( currentViewerId === viewerId );
	// 	}
	// 	return false;
	// }, [
	// 	getCurrentViewer,
	// 	viewerId,
	// ] );


	//
	// Adjust the scene for bounding boxes if necessary.
	//
	useEffect ( () =>
	{
		// Handle no viewer.
		if ( !viewer )
		{
			return;
		}

		// If the boxes are not supposed to be visible ...
		if ( false === boxesVisible )
		{
			// And they are not ...
			if ( !boxesScene )
			{
				return; // There is nothing to do.
			}

			// Remove the existing scene.
			const extraScene = viewer.extraScene;
			extraScene.removeChild ( extraScene.indexOf ( boxesScene ) );

			// Set this for next time.
			setBoxesScene ( null );

			// Render so that we see the change.
			viewer.requestRender();

			// We're done.
			return;
		}

		// If we get to here then the boxes are supposed to be visible.

		// Are they already visible?
		if ( boxesScene )
		{
			return; // There is nothing to do.
		}

		// If we get to here then we need a model scene.
		const modelScene = viewer.modelScene;
		if ( !modelScene )
		{
			return;
		}

		// Make the scene for the boxes.
		const boxes = buildBoundingBoxes ( modelScene );

		// It should not contribute to the bounds.
		boxes.addsToBounds = false;

		// Add the scene for the boxes.
		viewer.extraScene.addChild ( boxes );

		// Save it for next time.
		setBoxesScene ( boxes );

		// Render so that we see the change.
		viewer.requestRender();
	}, [
		boxesScene,
		boxesVisible,
		viewer,
	] );

	//
	// Show or hide the triangle edges.
	//
	useEffect ( () =>
	{
		// Handle no viewer.
		if ( !viewer )
		{
			return;
		}

		// Handle no model scene.
		const modelScene = viewer.modelScene;
		if ( !modelScene )
		{
			return;
		}

		// Change the shaders to ones that draw the edges, or back again.
		showTriangleEdges ( modelScene, edgesVisible );

		// Render so that we see the change.
		viewer.requestRender();
	}, [
		edgesVisible,
		viewer,
	] );


	//
	// Adjust the scene for two-sided lighting if necessary.
	//
	useEffect ( () =>
	{
		// Handle no viewer.
		if ( !viewer )
		{
			return;
		}

		// Get the model scene.
		const modelScene = viewer.modelScene;

		// Handle no model scene.
		if ( !modelScene )
		{
			return;
		}

		// Set the two-sided lighting.
		setTwoSidedLighting ( modelScene, twoSidedLighting );

		// Render so that we see the change.
		viewer.requestRender();
	}, [
		twoSidedLighting,
		viewer,
	] );

	//
	// Turn culling of the back faces on or off.
	//
	useEffect ( () =>
	{
		// Get the model scene.
		const modelScene = viewer?.modelScene;
		if ( !modelScene )
		{
			return;
		}

		// Set the culling.
		setCullBackFaces ( modelScene, cullBackFaces );

		// Render so that we see the change.
		viewer.requestRender();
	}, [
		cullBackFaces,
		viewer,
	] );

	//
	// Color the grid for the viewer palette, and again when it changes, like
	// when another is picked or the theme switches between light and dark.
	//
	useEffect ( () =>
	{
		// Handle no viewer.
		if ( !viewer )
		{
			return;
		}

		// Handle no grid.
		const grid = viewer.getDecorator ( Grid.getClassName() );
		if ( !( grid instanceof Grid ) )
		{
			return;
		}

		// Set the color. The grid is made again with it when it updates.
		grid.data = { color: [ ...ColorTool.fromHex ( viewerPalette.grid ) ] };
		grid.dirty = true;

		// Render so that we see the change.
		viewer.requestRender();
	}, [
		viewer,
		viewerPalette.grid,
	] );

	//
	// Handle when the mouse drags a file over this component.
	//
	const handleDragOver = useCallback ( ( event: DragEvent < HTMLDivElement > ) =>
	{
		event.preventDefault();
		event.stopPropagation();
	}, [] );

	//
	// Replace the model in the viewer with this one, which was read from a
	// file or is a sample made in code.
	//   name: the file name or the sample's name. The render stats show it
	//         for this model, and for a sample, the "Load samples" list uses
	//         it to check the sample's radio button.
	//   isSample: whether it's a sample, and not from a file.
	//
	const showModel = useCallback ( ( model: SceneNode, name: string, isSample: boolean ) =>
	{
		// Handle no viewer.
		if ( !viewer )
		{
			console.warn ( `No viewer found with id: ${viewerId}` );
			return;
		}

		// To speed things up later, calculate the bounds now.
		void model.bounds;

		// Show the triangle edges if they are on. Do the same for the other
		// buttons that change the model, when they're not in their default
		// state, which is what the file says.
		if ( edgesVisible )
		{
			showTriangleEdges ( model, true );
		}
		if ( twoSidedLighting )
		{
			setTwoSidedLighting ( model, true );
		}
		if ( false === cullBackFaces )
		{
			setCullBackFaces ( model, false );
		}

		// Remember the name, to say which model was measured.
		modelNames.set ( model, name );

		// Add the model to the scene.
		viewer.modelScene = model;

		// Remember which sample is shown, if any.
		const state = viewerStates.get ( viewerId );
		if ( state )
		{
			setViewerState ( viewerId, { ...state, sceneName: ( isSample ? name : null ) } );
		}

		// Make sure we don't have any boxes from the previous model.
		const extraScene = viewer.extraScene;
		extraScene.removeChild ( extraScene.indexOf ( boxesScene ) );
		setBoxesScene ( null );

		// Move the camera so we see the new model.
		viewer.viewAll ( { animate: false } );

		// Make the decorators update.
		viewer.dirtyDecorators();

		// Render so we see the new model.
		viewer.requestRender();
	}, [
		boxesScene,
		cullBackFaces,
		edgesVisible,
		setViewerState,
		twoSidedLighting,
		viewer,
		viewerId,
		viewerStates,
	] );

	//
	// Handle reading the given file.
	//
	const handleFileRead = useCallback ( async ( file: File ) =>
	{
		// Try to get a reader factory.
		const ext = ( file.name.split ( "." ).pop() ?? "" ).toLowerCase();
		const factory = getReader ( ext );

		// Handle no factory function.
		if ( !factory )
		{
			console.warn ( `No reader found for file extension: ${ext}` );
			return;
		}

		// Make the reader.
		const reader = factory();

		// Handle no reader.
		if ( !reader )
		{
			console.warn ( `Failed to create reader for file extension: ${ext}` );
			return;
		}

		// Attach the progress callback.
		reader.progress = throttle ( ( value: number, total: number ): boolean =>
		{
			// Did the reader change?
			if ( reader !== loader.current )
			{
				// This is supposed to stop the reader.
				return false;
			}

			// Handle values that are out of range.
			if ( ( value < 0 ) || ( total <= 0 ) || ( value > total ) )
			{
				// Keep going because it might fix itself.
				return true;
			}

			// Calculate the fraction, which should be in the range [ 0, 1 ].
			let fraction = ( value / total );

			// When we get to the end, hide it.
			if ( fraction >= 1 )
			{
				fraction = 0;
			}

			// Set the new progress value.
			setProgress ( fraction );

			// For debugging.
			// console.log ( `Reading ${( fraction * 100 ).toFixed ( 2 )}% of ${file.name}` );

			// Keep going.
			return true;
		},
		200 );

		// Initalize the model.
		let model: ( SceneNode | null ) = null;

		// Set the reader that we are now using.
		loader.current = reader;

		try
		{
			// Read the file.
			model = await reader.read ( file );
		}
		catch ( error )
		{
			if ( error instanceof Cancelled )
			{
				console.log ( `Reading was cancelled for file: ${file.name}` );
			}
			else
			{
				console.error ( `Error reading file ${file.name}:`, error );
			}

			// Hide the progress bar, unless another file is being read now.
			if ( reader === loader.current )
			{
				setProgress ( 0 );
			}
			return;
		}

		// Hide the progress bar.
		setProgress ( 0 );

		// Handle invalid model.
		if ( !model )
		{
			console.warn ( `Reader returned null model for file: ${file.name}` );
			return;
		}

		// Show it, and hide the hint.
		showModel ( model, file.name, false );
		setHasModel ( true );
	}, [
		showModel,
	] );

	//
	// Handle when the mouse drops a file on this component.
	//
	const handleDroppedFiles = useCallback ( ( event: DragEvent < HTMLDivElement > ) =>
	{
		event.preventDefault();
		event.stopPropagation();

		const { files } = event.dataTransfer;

		if ( files.length <= 0 )
		{
			return;
		}

		// Stop any previous file reading.
		loader.current = null;

		// Just read the first file.
		const file = files[0];

		console.log ( "Dropped file name:", file.name );

		// Handle reading the file. We don't need to wait for it.
		void handleFileRead ( file );
	}, [
		handleFileRead
	] );

	//
	// Handle a request to open a file, from an open file button.
	//
	useEffect ( () =>
	{
		// Is there a request, and is it for us?
		if ( openRequest?.viewerId !== viewerId )
		{
			return;
		}

		// It's ours, so take it.
		clearOpenRequest();

		// Stop any previous file reading.
		loader.current = null;

		console.log ( "Opened file name:", openRequest.file.name );

		// Handle reading the file. We don't need to wait for it.
		void handleFileRead ( openRequest.file );
	}, [
		clearOpenRequest,
		handleFileRead,
		openRequest,
		viewerId,
	] );

	//
	// Handle a request to show a scene made in code.
	//
	useEffect ( () =>
	{
		// Is there a request, and is it for us?
		if ( sceneRequest?.viewerId !== viewerId )
		{
			return;
		}

		// It's ours, so take it.
		clearSceneRequest();

		// Stop any file reading, so it doesn't replace the scene.
		loader.current = null;
		setProgress ( 0 );

		const scene = getSampleScene ( sceneRequest.name );
		if ( !scene )
		{
			console.warn ( `No scene named: ${sceneRequest.name}` );
			return;
		}

		showModel ( scene.build(), scene.name, true );
	}, [
		clearSceneRequest,
		sceneRequest,
		showModel,
		viewerId,
	] );

	//
	// Handle the progress bar's close button being pressed
	//
	const handleProgressBarClose = useCallback ( () =>
	{
		// This is supposed to stop the reader.
		loader.current = null;

		// Hide the progress bar.
		setProgress ( 0 );
	},
	[] );

	//
	// Handle getting or creating the viewer.
	//
	const getOrCreateViewer = useCallback ( () =>
	{
		// console.log ( "In getOrCreateViewer()" );

		// This should never happen.
		if ( !canvas.current )
		{
			throw new Error ( "Invalid canvas element" );
		}

		// Return the existing viewer if we have it.
		const state = viewerStates.get ( viewerId );
		if ( state )
		{
			const { viewer } = state;
			if ( viewer )
			{
				// console.log ( "Out getOrCreateViewer() with existing viewer" );
				return viewer;
			}
		}

		// Make the viewer and its state.
		const newViewer = new InternalViewer ( { canvas: canvas.current } );
		console.log ( `Internal viewer ${newViewer.id} created` );

		// Show the first scene made in code.
		const scene = SAMPLE_SCENES[0];
		const model = scene.build();
		modelNames.set ( model, scene.name );
		newViewer.modelScene = model;
		newViewer.viewAll ( { animate: false } );

		// Put the new viewer and its state in the store.
		const newState = createViewerState();
		newState.viewer = newViewer;
		newState.sceneName = scene.name;
		setViewerState ( viewerId, newState );

		// We need an immediate change in the state so do this too.
		// Otherwise, because of all the mounting and unmounting that happens at
		// startup in a developer build, this function gets entered multiple
		// times before another render, and we end up with two internal viewers
		// for each component.
		viewerStates.set ( viewerId, newState );

		// Make this the current viewer.
		setCurrentViewer ( viewerId );

		// console.log ( "Out getOrCreateViewer()" );

		// Return the viewer.
		return newViewer;
	}, [
		createViewerState,
		setCurrentViewer,
		setViewerState,
		viewerId,
		viewerStates,
	] );

	//
	// Make sure there is a viewer and it rendered.
	//
	useEffect ( () =>
	{
		// Should gracefully handle this somewhere else before we get here.
		if ( false === Device.valid )
		{
			throw new Error ( "Device is not initialized" );
		}

		// Should gracefully handle this somewhere else before we get here.
		if ( true === Device.isInitializing )
		{
			throw new Error ( "Device is already being initialized" );
		}

		// Get the viewer or make it if we have to.
		getOrCreateViewer().requestRender();
	},
	[ getOrCreateViewer, id ] );

	//
	// Called when the component mounts and unmounts.
	//
	useEffect ( () =>
	{
		console.log ( `Viewer component ${id} mounted` );

		return ( () =>
		{
			console.log ( `Viewer component ${id} unmounted` );
		} );
	},
	[ id ] );

	//
	// Render the progress bar if there is a value.
	//
	const renderProgressBar = useCallback ( ( value: number ) =>
	{
		// Clamp it to the range the component can handle.
		value = clampNumber ( ( value * 100 ), 0, 100 );

		// If there is no progress value then we're done.
		if ( value <= 0 )
		{
			return null;
		}

		// Return the progress bar.
		return (
			<Paper
				style = { {
					position: "absolute",
					bottom: "20px",
					left: "50%",
					transform: "translateX(-50%)",
					width: "90%",
					display: "flex",
					alignItems: "center",
					gap: "10px",
					padding: "0px 8px 0px 8px",
					borderRadius: "5px",
				} }
			>
				<LinearProgress
					value = { value }
					variant = "determinate"
					sx = { {
						flex: 1,
						margin: 0,
						padding: 0,
						height: "6px",
						borderRadius: "2px",
					} }
				/>
				<span
					style = { {
						minWidth: "3.5em",
						textAlign: "right",
						fontSize: "small",
					} }
				>
					{ value.toFixed ( 1 ) } %
				</span>
				<IconButton
					size = "small"
					onClick = { handleProgressBarClose }
				>
					<CloseIcon
						style = { {
							fontSize: "small",
						} }
						sx = { {
							color: "error.main",
						} }
					/>
				</IconButton>
			</Paper>
		);
	}, [ handleProgressBarClose ] );

	//
	// Render the hint that says how to open a file. It fades away once a
	// model is shown, and hides while one is read, to make room for the
	// progress bar.
	//
	const renderHint = useCallback ( ( visible: boolean ) =>
	{
		// The close button sets this, so the hint stays hidden.
		const handleClose = () => { setHintClosed ( true ); };

		return (
			<Paper
				elevation = { 0 }
				sx = { panelBackground }
				style = { {
					position: "absolute",
					// At the top, where the grid doesn't make it hard to read,
					// and as far from it as the panel on the left is.
					top: "10px",
					left: "50%",
					transform: "translateX(-50%)",
					width: "max-content",
					maxWidth: "90%",
					// The button on the left, and the text to its right,
					// centered on each other vertically.
					display: "flex",
					flexDirection: "row",
					alignItems: "center",
					gap: "16px",
					// More on the right for the close button.
					padding: "10px 30px 10px 16px",
					borderRadius: "5px",
					fontSize: "small",
					textAlign: "left",
					opacity: ( visible ? 1 : 0 ),
					// It fades in and out. The background's transition is
					// repeated here because this replaces the one in "sx".
					transition: "opacity 1s, background-color 0.3s",
					pointerEvents: ( visible ? "auto" : "none" ),
				} }
			>
				<div
					style = { {
						// So the button doesn't get squeezed when the text wraps.
						flexShrink: 0,
					} }
				>
					<OpenFileButton
						outlined = { true }
						viewerId = { viewerId }
					/>
				</div>
				<div>
					{ finePointer ?
						"Open or drag and drop an STL, PLY, or glTF file to view it." :
						"Open an STL, PLY, or glTF file to view it." }
					<br/>
					There is no server involved; all processing of the file will
					happen in JavaScript in this browser.
				</div>
				<IconButton
					size = "small"
					onClick = { handleClose }
					style = { {
						position: "absolute",
						top: "2px",
						right: "2px",
					} }
				>
					<CloseIcon
						style = { {
							fontSize: "small",
						} }
					/>
				</IconButton>
			</Paper>
		);
	}, [
		finePointer,
		viewerId,
	] );

	console.log ( `Viewer component ${id} render count ${componentRenderCount++}` );

	//
	// Render the components.
	//
	return (
		<div
			{ ...rest }
			style = { {
				// So that the hint and progress bar are placed in this viewer.
				position: "relative",
				...style,
			} }
			onDragOver = { handleDragOver }
			onDrop = { handleDroppedFiles }
		>
			<canvas
				style = { {
					width: "100%",
					height: "100%",
				} }
				ref = { canvas }
			>
			</canvas>
			{ renderHint ( ( !hasModel ) && ( !hintClosed ) && ( progress <= 0 ) ) }
			{ renderProgressBar ( progress ) }
		</div>
	);
}
