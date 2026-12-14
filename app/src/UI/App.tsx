///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Application component.
//
///////////////////////////////////////////////////////////////////////////////

import { Button } from "./Button";
import { GpuInfo } from "./GpuInfo";
import { Initialize } from "./Initialize";
import { OpenFileButton } from "./OpenFile";
import { RenderStats } from "./RenderStats";
import { Panel } from "./Panel";
import {
	MenuItem,
	Radio,
	Select,
	SelectChangeEvent,
	useColorScheme,
	useTheme,
} from "@mui/material";
import { useViewerPalette, useViewerStore } from "../State";
import { copyScreenshot, saveScreenshot } from "../Tools/Screenshot";
import { SAMPLE_SCENES } from "../Tools/Scenes";
import { Viewer } from "./Viewer";
import { ViewerPalettes } from "./ViewerPalettes";
import {
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import {
	DEVELOPER_BUILD,
	Device,
	Grid,
	Viewer as InternalViewer,
	PLY,
	PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY,
	PLY_MAX_VERTICES_FOR_16_BIT_INDICES,
	Trackball,
} from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	For debugging.
//
///////////////////////////////////////////////////////////////////////////////

let renderCount = 0;


///////////////////////////////////////////////////////////////////////////////
//
//	Constants used below.
//
///////////////////////////////////////////////////////////////////////////////

const LEFT_VIEWER = "left_viewer";
const RIGHT_VIEWER = "right_viewer";
const NUM_VIEWERS = 1; // Make it 2 to test two viewers side by side.


///////////////////////////////////////////////////////////////////////////////
//
//	Which information panel is shown, if any. Only one is, so that they don't
//	cover too much of the viewer.
//
///////////////////////////////////////////////////////////////////////////////

type IInfoPanel = ( "gpu" | "stats" | null );


///////////////////////////////////////////////////////////////////////////////
//
//	Application component.
//
///////////////////////////////////////////////////////////////////////////////

export function App()
{
	// Get the state.
	const [ count, setCount ] = useState ( 0 );
	const [ showPanel, setShowPanel ] = useState ( true );
	const [ showDeveloperControls, setShowDeveloperControls ] = useState ( DEVELOPER_BUILD );
	const [ infoPanel, setInfoPanel ] = useState < IInfoPanel > ( null );
	const [ use16BitIndices, setUse16BitIndices ] = useState ( () => ( PLY.maxVerticesPerGeometry <= PLY_MAX_VERTICES_FOR_16_BIT_INDICES ) );
	const { palette } = useTheme();
	const { mode, setMode } = useColorScheme();
	const viewerPalette = useViewerPalette();
	const createViewerState = useViewerStore ( ( store ) => store.createViewerState );
	const currentViewerId   = useViewerStore ( ( store ) => store.current );
	const requestScene      = useViewerStore ( ( store ) => store.requestScene );
	const setCurrentViewer  = useViewerStore ( ( store ) => store.setCurrentViewer );
	const setViewerState    = useViewerStore ( ( store ) => store.setViewerState );
	const viewerStates      = useViewerStore ( ( store ) => store.viewers );

	//
	// Get the viewer, which may be null.
	//
	const viewer = useMemo ( (): ( InternalViewer | null ) =>
	{
		if ( currentViewerId )
		{
			const state = viewerStates.get ( currentViewerId );
			if ( state )
			{
				return ( state.viewer );
			}
		}
		return null;
	}, [
		currentViewerId,
		viewerStates,
	] );

	//
	// Get the viewer state.
	//
	const { boxesVisible, cullBackFaces, edgesVisible, sceneName, twoSidedLighting } = useMemo ( () =>
	{
		const state = ( currentViewerId ? ( viewerStates.get ( currentViewerId ) ) : null );
		return ( state ?? createViewerState() );
	}, [
		createViewerState,
		currentViewerId,
		viewerStates,
	] );

	//
	// Get the build-time timestamp as a formatted string.
	//
	const buildTimeStamp = useMemo ( () =>
	{
		const date = new Date ( BUILD_TIME_STAMP );
		const Y = date.getFullYear();
		const M = String ( date.getMonth() + 1 ).padStart ( 2, '0' );
		const D = String ( date.getDate()      ).padStart ( 2, '0' );
		const h = String ( date.getHours()     ).padStart ( 2, '0' );
		const m = String ( date.getMinutes()   ).padStart ( 2, '0' );
		const s = String ( date.getSeconds()   ).padStart ( 2, '0' );
		return ( `${Y}-${M}-${D} ${h}:${m}:${s}` );
	},
	[] );

	//
	// Handle when the viewer is clicked.
	//
	const handleViewerClick = useCallback ( ( viewerId: string ) =>
	{
		setCurrentViewer ( viewerId );
	},
	[ setCurrentViewer ] );

	//
	// Handle when the panel toggle button is clicked.
	//
	const handleTogglePanel = useCallback ( () =>
	{
		setShowPanel ( ( current ) =>
		{
			return ( !current );
		} );
	},
	[ setShowPanel ] );

	//
	// Handle the "allow animations" button.
	//
	const handleAllowAnimations = useCallback ( () =>
	{
		if ( viewer )
		{
			const { animations } = viewer.options;
			animations.allow = !animations.allow;
			setCount ( count + 1 );
			console.log ( `Allow animations: ${animations.allow}` );
		}
	},
	[ count, viewer ] );

	//
	// Handle the trackball mode button.
	//
	const handleTrackballMode = useCallback ( () =>
	{
		if ( !viewer )
		{
			return;
		}

		const { navBase: trackball } = viewer;
		if ( trackball instanceof Trackball )
		{
			trackball.mode = "track_ball";
			setCount ( count + 1 );
		}
	},
	[ count, viewer ] );

	//
	// Handle the turntable mode button.
	//
	const handleTurntableMode = useCallback ( () =>
	{
		if ( !viewer )
		{
			return;
		}

		const { navBase: trackball } = viewer;
		if ( trackball instanceof Trackball )
		{
			trackball.mode = "turn_table";
			setCount ( count + 1 );
		}
	},
	[ count, viewer ] );

	//
	// Handle the theme buttons. MUI saves the choice so it's used next time.
	//
	const handleLightTheme = useCallback ( () =>
	{
		setMode ( "light" );
	},
	[ setMode ] );
	const handleDarkTheme = useCallback ( () =>
	{
		setMode ( "dark" );
	},
	[ setMode ] );
	const handleSystemTheme = useCallback ( () =>
	{
		setMode ( "system" );
	},
	[ setMode ] );

	//
	// Render the 3D viewer.
	//
	const handleViewerRender = useCallback ( () =>
	{
		if ( viewer )
		{
			viewer.requestRender();
		}
	},
	[ viewer ] );

	//
	// Reset the viewer's camera.
	//
	const handleViewerReset = useCallback ( () =>
	{
		if ( viewer )
		{
			viewer.viewAll ( { resetRotation: true } );
			viewer.requestRender();
		}
	},
	[ viewer ] );

	//
	// Simulate a lost device.
	//
	const handleSimulateDeviceLost = useCallback ( () =>
	{
		// This destroys the GPU device the way a real loss would. For a real
		// loss, open "about:gpucrash" in another Chrome tab, as described here:
		// https://toji.dev/webgpu-best-practices/device-loss.html
		Device.simulateLost();
	},
	[] );

	//
	// Copy a screenshot of the current viewer to the clipboard.
	//
	const handleCopyScreenshot = useCallback ( () =>
	{
		if ( viewer )
		{
			copyScreenshot ( viewer ).catch ( ( error: unknown ) =>
			{
				console.error ( "Failed to copy the screenshot:", error );
			} );
		}
	},
	[ viewer ] );

	//
	// Save a screenshot of the current viewer to a file.
	//
	const handleSaveScreenshot = useCallback ( () =>
	{
		if ( viewer )
		{
			saveScreenshot ( viewer ).catch ( ( error: unknown ) =>
			{
				console.error ( "Failed to save the screenshot:", error );
			} );
		}
	},
	[ viewer ] );

	//
	// Handle the 16-bit indices button.
	//
	// It changes the PLY reader's setting, which applies to the files read
	// after this. With 16-bit indices the geometries are smaller, and there
	// are more of them.
	//
	const handleUse16BitIndices = useCallback ( () =>
	{
		const use16 = ( PLY.maxVerticesPerGeometry > PLY_MAX_VERTICES_FOR_16_BIT_INDICES );
		PLY.maxVerticesPerGeometry = ( use16 ?
			PLY_MAX_VERTICES_FOR_16_BIT_INDICES :
			PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY );
		setUse16BitIndices ( use16 );
	}, [] );

	//
	// Handle the GPU info button. It hides the render stats if they're shown,
	// and pressed again, it hides the GPU info.
	//
	const handleShowGpuInfo = useCallback ( () =>
	{
		setInfoPanel ( ( current ) => ( ( "gpu" === current ) ? null : "gpu" ) );
	},
	[] );

	//
	// Handle the render stats button. It hides the GPU info if it's shown,
	// and pressed again, it hides the render stats.
	//
	const handleShowStats = useCallback ( () =>
	{
		setInfoPanel ( ( current ) => ( ( "stats" === current ) ? null : "stats" ) );
	},
	[] );

	//
	// Handle the frustum culling button.
	//
	const handleFrustumCulling = useCallback ( () =>
	{
		if ( viewer )
		{
			viewer.frustumCulling = !viewer.frustumCulling;
			viewer.requestRender();
			setCount ( count + 1 );
		}
	},
	[ count, viewer ] );

	//
	// Handle the show grid button.
	//
	const handleShowGrid = useCallback ( () =>
	{
		if ( viewer )
		{
			const decorator = viewer.getDecorator ( Grid.getClassName() );
			if ( decorator )
			{
				decorator.visible = !decorator.visible;
				setCount ( count + 1 );
				viewer.requestRender();
			}
		}
	}, [ count, viewer ] );

	//
	// Handle the show bounding boxes button.
	//
	const handleShowBoundingBoxes = useCallback ( () =>
	{
		if ( currentViewerId )
		{
			const vs = viewerStates.get ( currentViewerId );
			if ( vs )
			{
				const visible = vs.boxesVisible;
				setViewerState ( currentViewerId, { ...vs, boxesVisible: !visible } );
			}
		}
	}, [
		currentViewerId,
		setViewerState,
		viewerStates,
	] );

	//
	// Handle the show triangle edges button.
	//
	const handleShowTriangleEdges = useCallback ( () =>
	{
		if ( currentViewerId )
		{
			const vs = viewerStates.get ( currentViewerId );
			if ( vs )
			{
				const visible = vs.edgesVisible;
				setViewerState ( currentViewerId, { ...vs, edgesVisible: !visible } );
			}
		}
	}, [
		currentViewerId,
		setViewerState,
		viewerStates,
	] );

	//
	// Handle the cull back faces button.
	//
	const handleCullBackFaces = useCallback ( () =>
	{
		if ( currentViewerId )
		{
			const vs = viewerStates.get ( currentViewerId );
			if ( vs )
			{
				setViewerState ( currentViewerId, { ...vs, cullBackFaces: !vs.cullBackFaces } );
			}
		}
	}, [
		currentViewerId,
		setViewerState,
		viewerStates,
	] );

	//
	// Handle the use two-sided lighting button.
	//
	const handleUseTwoSidedLighting = useCallback ( () =>
	{
		if ( currentViewerId )
		{
			const vs = viewerStates.get ( currentViewerId );
			if ( vs )
			{
				const tsl = vs.twoSidedLighting;
				setViewerState ( currentViewerId, { ...vs, twoSidedLighting: !tsl } );
			}
		}
	}, [
		currentViewerId,
		setViewerState,
		viewerStates,
	] );

	//
	// Handle a scene being picked from the list.
	//
	const handleSceneChange = useCallback ( ( event: SelectChangeEvent ) =>
	{
		requestScene ( event.target.value );
	},
	[ requestScene ] );

	//
	// Handle the button that shows and hides the developer controls.
	//
	const handleShowDeveloperControls = useCallback ( () =>
	{
		setShowDeveloperControls ( ( show ) => !show );
	},
	[] );

	//
	// Return a vertical space.
	//
	const verticalSpace = useCallback ( ( height?: number ) =>
	{
		height ??= 10;

		return (
			<div style = { { height: `${height}px` } } />
		);
	},
	[] );

	//
	// Called when the component mounts.
	//
	useEffect ( () =>
	{
		const handler = ( input: KeyboardEvent ) =>
		{
			// Do nothing if there is no current viewer.
			if ( !viewer )
			{
				return;
			}

			// We are in a "key up" event handler but we want to know if the viewer
			// found a command for the corresponding "key down" event.
			const event = viewer.makeEvent ( "key_down", input );

			// Make the set of keys that are down include this key.
			event.keysDown.add ( input.code );

			// Try to find a command.
			const command = viewer.getCommand ( event );

			// Do nothing if the viewer ignored this event.
			if ( !command )
			{
				return;
			}

			// If we get to here then re-render the user interface so that it
			// accurately reflects the state of the current viewer. For example,
			// pressing 't' will toggle between trackball and turntable modes,
			// and the panel buttons need to update accordingly.
			setCount ( count + 1 );
		};

		const type = "keyup";
		globalThis.addEventListener ( type, handler, false );

		return ( () =>
		{
			globalThis.removeEventListener ( type, handler, false );
		} );
	},
	[ count, viewer ] );

	//
	// Render the first panel in the top left position.
	//
	const panel1 = useMemo ( () =>
	{
		// Is the panel hidden?
		if ( !showPanel )
		{
			return null;
		}

		// If there's no viewer then everybody is disabled.
		const disabled = !viewer;

		// The scenes in the list. Some are only for developers.
		const listedScenes = SAMPLE_SCENES.filter ( ( scene ) => ( showDeveloperControls || !scene.developer ) );

		return (
			<Panel
				style = { {
					paddingTop: "10px",
					paddingLeft: "6px",
					overflow: "hidden",
				} }
			>
				<div
					style = { {
						display: "flex",
						flexDirection: "column",
						alignItems: "flex-start",
					} }
				>
					<OpenFileButton
						disabled = { disabled }
					/>
					<Select
						variant = "standard"
						disableUnderline = { true }
						disabled = { disabled }
						displayEmpty = { true }
						value = { ( ( sceneName && listedScenes.some ( ( scene ) => ( scene.name === sceneName ) ) ) ? sceneName : "" ) }
						onChange = { handleSceneChange }
						renderValue = { () => "Load samples" }
						sx = { {
							marginLeft: "38px",
							fontSize: "14px",
							color: palette.text.primary,
						} }
					>
						{ listedScenes.map ( ( scene ) =>
							<MenuItem
								key = { scene.name }
								value = { scene.name }
								sx = { { fontSize: "14px", paddingLeft: "6px" } }
							>
								<Radio
									checked = { scene.name === sceneName }
									size = "small"
									sx = { { padding: "0px 6px 0px 0px" } }
								/>
								{ scene.name }
							</MenuItem>
						) }
					</Select>
					{ verticalSpace() }
					<Button
						disabled = { disabled }
						onClick = { handleTrackballMode }
						value = { "track_ball" === viewer?.navBase.rotationMode }
						radio = { true }
					>
						Trackball rotation
					</Button>
					<Button
						disabled = { disabled }
						onClick = { handleTurntableMode }
						value = { "turn_table" === viewer?.navBase.rotationMode }
						radio = { true }
					>
						Turntable rotation
					</Button>
					{ verticalSpace() }
					<Button
						disabled = { disabled }
						onClick = { handleViewerReset }
					>
						Reset navigation
					</Button>
					{ verticalSpace() }
					<Button
						disabled = { disabled }
						onClick = { handleCopyScreenshot }
					>
						Copy screenshot
					</Button>
					<Button
						disabled = { disabled }
						onClick = { handleSaveScreenshot }
					>
						Save screenshot
					</Button>
					{ verticalSpace() }
					<Button
						disabled = { disabled }
						onClick = { handleShowGpuInfo }
						value = { "gpu" === infoPanel }
						radio = { true }
					>
						GPU info
					</Button>
					<Button
						disabled = { disabled }
						onClick = { handleShowStats }
						value = { "stats" === infoPanel }
						radio = { true }
					>
						Render stats
					</Button>
					{ verticalSpace() }
					<Button
						disabled = { disabled }
						onClick = { handleShowGrid }
						value = { viewer ? viewer.getDecorator ( Grid.getClassName() )?.visible : false }
					>
						Grid
					</Button>
					<Button
						disabled = { disabled }
						onClick = { handleShowTriangleEdges }
						value = { edgesVisible }
					>
						Triangle edges
					</Button>
					<Button
						disabled = { disabled }
						onClick = { handleUseTwoSidedLighting }
						value = { twoSidedLighting }
					>
						Two-sided lighting
					</Button>
					{ verticalSpace() }
					<Button
						onClick = { handleLightTheme }
						value = { "light" === mode }
						radio = { true }
					>
						Light theme
					</Button>
					<Button
						onClick = { handleDarkTheme }
						value = { "dark" === mode }
						radio = { true }
					>
						Dark theme
					</Button>
					<Button
						onClick = { handleSystemTheme }
						value = { "system" === mode }
						radio = { true }
					>
						System theme
					</Button>
					<ViewerPalettes />
					{ verticalSpace() }
					<Button
						onClick = { handleShowDeveloperControls }
						value = { showDeveloperControls }
					>
						Show developer controls
					</Button>
					{ ( showDeveloperControls ) ?
						<>
							{ verticalSpace() }
							<Button
								disabled = { disabled }
								onClick = { handleAllowAnimations }
								value = { viewer ? viewer.options.animations.allow : false }
							>
								Allow animations
							</Button>
							{ verticalSpace() }
							<Button
								disabled = { disabled }
								onClick = { handleViewerRender }
							>
								Render viewer
							</Button>
							<Button
								disabled = { disabled }
								onClick = { handleSimulateDeviceLost }
							>
								Simulate device lost
							</Button>
							{ verticalSpace() }
							<Button
								disabled = { disabled }
								onClick = { handleFrustumCulling }
								value = { viewer ? viewer.frustumCulling : true }
							>
								Frustum culling
							</Button>
							<Button
								disabled = { disabled }
								onClick = { handleShowBoundingBoxes }
								value = { boxesVisible }
							>
								Bounding boxes
							</Button>
							<Button
								disabled = { disabled }
								onClick = { handleCullBackFaces }
								value = { cullBackFaces }
							>
								Cull back faces
							</Button>
							<Button
								disabled = { disabled }
								onClick = { handleUse16BitIndices }
								value = { use16BitIndices }
							>
								16-bit indices
							</Button>
						</> :
						null }
					{ verticalSpace() }
					<div
						style = { {
							display: "flex",
							width: "100%",
							justifyContent: "center",
							fontSize: "14px",
						} }
					>
						{ buildTimeStamp }
					</div>
				</div>
			</Panel>
		);
	}, [
		boxesVisible,
		buildTimeStamp,
		cullBackFaces,
		edgesVisible,
		handleAllowAnimations,
		handleCopyScreenshot,
		handleCullBackFaces,
		handleDarkTheme,
		handleFrustumCulling,
		handleLightTheme,
		handleSaveScreenshot,
		handleSceneChange,
		handleShowBoundingBoxes,
		handleShowDeveloperControls,
		handleShowGpuInfo,
		handleShowGrid,
		handleShowStats,
		handleShowTriangleEdges,
		handleSimulateDeviceLost,
		handleSystemTheme,
		handleTrackballMode,
		handleTurntableMode,
		handleUse16BitIndices,
		handleUseTwoSidedLighting,
		handleViewerRender,
		handleViewerReset,
		infoPanel,
		mode,
		palette,
		sceneName,
		showDeveloperControls,
		showPanel,
		twoSidedLighting,
		use16BitIndices,
		verticalSpace,
		viewer,
	] );

	//
	// Render a viewer component.
	//
	const renderViewer = useCallback ( ( viewerId: string ) =>
	{
		const border = ( ( NUM_VIEWERS > 1 ) ?
			`1px ${( viewerId === currentViewerId ) ? "solid red" : "solid transparent" }` :
			"none"
		);

		return (
			<div
				style = { {
					boxSizing: "border-box",
					flexGrow: 1,
					height: "100%",
					border,
				} }
			>
				<Viewer
					style = { {
						width: "100%",
						height: "100%",
					} }
					viewerId = { viewerId }
					onClick = { () => handleViewerClick ( viewerId ) }
				/>
			</div>
		);
	}, [
		currentViewerId,
		handleViewerClick,
	] );

	//
	// Render the left viewer.
	//
	const leftViewer = useMemo ( () =>
	{
		return renderViewer ( LEFT_VIEWER );
	}, [
		renderViewer,
	] );

	//
	// Render the right viewer.
	//
	const rightViewer = useMemo ( () =>
	{
		return renderViewer ( RIGHT_VIEWER );
	}, [
		renderViewer,
	] );

	console.log ( `App render count ${++renderCount}` );

	//
	// Render the components.
	//
	return (
		<div
			style = { {
				height: "100vh",
				overflow: "hidden",
				// The viewer's background, from the palette picked for the
				// theme's mode.
				background: `linear-gradient(${viewerPalette.top}, ${viewerPalette.bottom})`,
			} }
		>
			<div
				style = { {
					position: "absolute",
					top: "10px",
					left: "10px",
					zIndex: 1, // Over the viewers, which are positioned too.
					display: "flex",
					flexDirection: "row",
					gap: "10px",
				} }
			>
				<button
					style = { {
						position: "absolute",
						top: "-25px",
						left: "-25px",
						width: "30px",
						height: "30px",
						transform: "rotate(45deg)",
						border: `2px solid ${palette.divider}`,
						background: `${palette.background.paper}`,
					} }
					onClick = { handleTogglePanel }
				>
				</button>
				{ panel1 }
				{ ( "gpu" === infoPanel ) ? <GpuInfo /> : null }
				{ ( "stats" === infoPanel ) ? <RenderStats /> : null }
			</div>
			<Initialize>
				<div
					style = { {
						display: "flex",
						flexDirection: "row",
						width: "100%",
						height: "100%",
					} }
				>
					{ leftViewer }
					{ ( NUM_VIEWERS > 1 ) ? rightViewer : null }
				</div>
			</Initialize>
		</div>
	);
}
