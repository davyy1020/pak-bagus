// 3D Assembly Line Simulation Engine using Three.js - Bottle Capping Line
// Conveyor: Physical moving modular plastic chain curved conveyor with aluminum side guides and center divider.
// Mechatronics: White 6-DOF industrial robot arm with capping toolhead.

class AssemblyLineSimulation {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;
    
    // Configuration
    this.speedMultiplier = 1.0;
    this.mergeType = 'robot'; 
    this.isPaused = false;
    this.capPicked = false;
    
    // Actuators & Motor States
    this.motorA = false;
    this.motorB = false;
    this.mergeActuator = false;
    
    // Curve parameters
    this.progressA = 0.0;
    this.progressB = 0.0;
    this.progressExitList = [];
    
    // Meshes
    this.boxA = null; // Bottle
    this.boxB = null; // Cap
    this.mergedProducts = [];
    
    // Belt Modular Links arrays
    this.beltLinksA = [];
    this.beltLinksB = [];
    this.beltLinksExit = [];
    
    // Sensors
    this.sensorATripped = false;
    this.sensorBTripped = false;
    this.sensorMergeTripped = false;
    
    this.mergeInProgress = false;
    this.mergeProgress = 0.0;
    this.robotState = 'idle'; // 'idle', 'moving_to_cap', 'picking', 'moving_to_bottle', 'placing', 'returning'
    this.pusherState = 'idle';
    
    // FX systems
    this.particles = [];
    this.billboards = [];
    
    this.init();
  }
  
  init() {
    // 1. Scene setup
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf1f5f9);
    this.scene.fog = new THREE.FogExp2(0xf1f5f9, 0.015);
    
    // 2. Camera setup
    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.1, 100);
    this.camera.position.set(0, 13, 19);
    
    // 3. Renderer setup
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);
    
    // 4. Orbit Controls
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 30;
    this.controls.target.set(0, 0.5, 0);
    
    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    this.scene.add(ambientLight);
    
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    dirLight.position.set(-10, 18, 8);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.0006;
    this.scene.add(dirLight);
    
    const backLight = new THREE.DirectionalLight(0xe0e7ff, 0.35);
    backLight.position.set(10, 8, -8);
    this.scene.add(backLight);
    
    // 6. Define Curves (Matching Y-Conveyor merging at origin)
    // Lane A (Bottles)
    this.curveA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-14, 0.8, 4.0),
      new THREE.Vector3(-8, 0.8, 3.2),
      new THREE.Vector3(-4, 0.8, 0.5),
      new THREE.Vector3(-2, 0.8, 0.5),
      new THREE.Vector3(0, 0.8, 0.5)
    ]);
    
    // Lane B (Caps)
    this.curveB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-14, 0.8, -4.0),
      new THREE.Vector3(-8, 0.8, -3.2),
      new THREE.Vector3(-4, 0.8, -0.5),
      new THREE.Vector3(-2, 0.8, -0.5),
      new THREE.Vector3(0, 0.8, -0.5)
    ]);
    
    // Exit path (Starts at Z=0.5 and curves to center Z=0.0)
    this.curveExit = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.8, 0.5),
      new THREE.Vector3(2, 0.8, 0.45),
      new THREE.Vector3(5, 0.8, 0.0),
      new THREE.Vector3(9, 0.8, 0.0),
      new THREE.Vector3(14, 0.8, 0.0)
    ]);
    
    // 7. Create Visual Elements
    this.createEnvironment();
    this.createYConveyorSystem();
    this.createSensors();
    this.createStackLight();
    this.createCappingRobot();
    this.createCrossPusher();
    this.createReceivingBin();
    
    // Spawn initial items
    this.spawnBoxA();
    this.spawnBoxB();
    
    window.addEventListener('resize', () => this.onWindowResize());
    
    this.animate();
  }
  
  onWindowResize() {
    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
  }
  
  createEnvironment() {
    // Floor
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    
    const grid = new THREE.GridHelper(50, 30, 0xcbd5e1, 0xe2e8f0);
    grid.position.y = 0.01;
    this.scene.add(grid);
    
    // Industrial wall background
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 })
    );
    wall.position.set(0, 6, -18);
    this.scene.add(wall);
    
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(50, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color: 0x1e6ff1 })
    );
    trim.position.set(0, 3.0, -17.9);
    this.scene.add(trim);
  }
  
  // Creates Conveyors with realistic frames and moving modular chain links
  createYConveyorSystem() {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xc8d1e0, metalness: 0.8, roughness: 0.25 }); // Brushed aluminum
    const legMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.3 }); // Aluminum profile
    const linkMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5, metalness: 0.15 }); // Deep Blue modular plastic chain
    
    // Helper to build conveyor along curve path
    const buildConveyorPath = (curve, steps = 30, beltWidth = 0.9, showMiddleDivider = false, linkArray = []) => {
      const points = curve.getPoints(steps);
      const height = 0.5;
      
      // 1. Create Side frame rails and support legs
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const tangent = curve.getTangentAt(i / steps).normalize();
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        
        // Side guides
        const segmentGeo = new THREE.BoxGeometry(0.18, height, 0.45);
        
        const railL = new THREE.Mesh(segmentGeo, frameMat);
        railL.position.copy(pt).add(normal.clone().multiplyScalar(beltWidth / 2 + 0.08));
        railL.position.y -= height / 2;
        railL.lookAt(pt.clone().add(tangent));
        railL.castShadow = true;
        this.scene.add(railL);
        
        const railR = new THREE.Mesh(segmentGeo, frameMat);
        railR.position.copy(pt).add(normal.clone().multiplyScalar(-(beltWidth / 2 + 0.08)));
        railR.position.y -= height / 2;
        railR.lookAt(pt.clone().add(tangent));
        railR.castShadow = true;
        this.scene.add(railR);
        
        // Middle divider guide rail (if active)
        if (showMiddleDivider && pt.x > -4.5 && pt.x < 0.5) {
          const divider = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.45), frameMat);
          divider.position.set(pt.x, pt.y + 0.08, 0); // Center at z = 0
          divider.lookAt(new THREE.Vector3(pt.x + tangent.x, pt.y + 0.08, 0));
          divider.castShadow = true;
          this.scene.add(divider);
        }
        
        // Support Legs
        if (i % 6 === 0 && i < points.length - 1) {
          const legGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.8);
          const footGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.05);
          const footMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
          
          const buildLeg = (offsetScalar) => {
            const leg = new THREE.Mesh(legGeo, legMat);
            leg.position.copy(pt).add(normal.clone().multiplyScalar(offsetScalar));
            leg.position.y = 0.4;
            leg.castShadow = true;
            
            const foot = new THREE.Mesh(footGeo, footMat);
            foot.position.y = -0.4;
            leg.add(foot);
            
            this.scene.add(leg);
          };
          
          buildLeg(beltWidth / 2);
          buildLeg(-beltWidth / 2);
        }
      }
      
      // 2. Generate actual physical links that slide along the curve path
      const curveLength = curve.getLength();
      const linkLength = 0.22;
      const linkCount = Math.ceil(curveLength / linkLength) + 1; // Dynamic count with safety buffer
      const linkThickness = 0.03;
      const linkGeo = new THREE.BoxGeometry(beltWidth - 0.02, linkThickness, linkLength + 0.02); // Small overlap for seamless belt
      
      for (let j = 0; j < linkCount; j++) {
        const mesh = new THREE.Mesh(linkGeo, linkMat);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        
        const prog = j / linkCount;
        const pt = curve.getPointAt(prog);
        mesh.position.copy(pt);
        mesh.position.y -= 0.01;
        
        const tan = curve.getTangentAt(prog);
        mesh.lookAt(pt.clone().add(tan));
        
        this.scene.add(mesh);
        linkArray.push({ mesh, progress: prog });
      }
    };
    
    // Build Lanes A & B and exit lane matching the Y-conveyor layout
    buildConveyorPath(this.curveA, 25, 0.82, true, this.beltLinksA); // Lane A draws center divider rail
    buildConveyorPath(this.curveB, 25, 0.82, false, this.beltLinksB);
    
    // Draw exit conveyor straight and centered at Z=0.0
    const drawCurveExit = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.8, 0.0),
      new THREE.Vector3(14, 0.8, 0.0)
    ]);
    buildConveyorPath(drawCurveExit, 18, 1.85, false, this.beltLinksExit); // Wide exit belt merging both streams
    
    // 3. Workspace / Support Table for Robot & Assemblies
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.2 });
    const tableLegMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.1, 2.0),
      tableMat
    );
    tableTop.position.set(0.6, 0.75, -0.5);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    this.scene.add(tableTop);
    
    // legs for table
    const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.7);
    const legPositions = [
      [0.0, 0.35, 0.3],
      [1.2, 0.35, 0.3],
      [0.0, 0.35, -1.3],
      [1.2, 0.35, -1.3]
    ];
    legPositions.forEach(pos => {
      const leg = new THREE.Mesh(legGeo, tableLegMat);
      leg.position.set(pos[0], pos[1], pos[2]);
      leg.castShadow = true;
      this.scene.add(leg);
    });
  }
  
  createSensors() {
    const postGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.0);
    const ledGeo = new THREE.SphereGeometry(0.05, 12, 12);
    
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8 });
    this.ledMatA = new THREE.MeshBasicMaterial({ color: 0x12b76a });
    this.ledMatB = new THREE.MeshBasicMaterial({ color: 0x12b76a });
    this.ledMatMerge = new THREE.MeshBasicMaterial({ color: 0x12b76a });
    
    const spawnSensor = (pos, normal, ledMat) => {
      const group = new THREE.Group();
      
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.y = 0.5;
      post.castShadow = true;
      group.add(post);
      
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0, 1.05, 0);
      group.add(led);
      
      const beamGeo = new THREE.CylinderGeometry(0.006, 0.006, 1.2, 8, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({ color: 0x12b76a, transparent: true, opacity: 0.15 });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 0.9, -0.6);
      group.add(beam);
      
      group.position.copy(pos);
      group.lookAt(pos.clone().add(normal));
      
      this.scene.add(group);
      return { led, beam, beamMat };
    };
    
    // Position sensors at t = 0.95 along paths (closer to robot merge throat)
    const ptA = this.curveA.getPointAt(0.95);
    const tanA = this.curveA.getTangentAt(0.95);
    const normA = new THREE.Vector3(-tanA.z, 0, tanA.x).normalize();
    this.sensA = spawnSensor(ptA.clone().add(normA.clone().multiplyScalar(0.75)), normA.clone().negate(), this.ledMatA);
    
    const ptB = this.curveB.getPointAt(0.95);
    const tanB = this.curveB.getTangentAt(0.95);
    const normB = new THREE.Vector3(-tanB.z, 0, tanB.x).normalize();
    this.sensB = spawnSensor(ptB.clone().add(normB.clone().multiplyScalar(-0.75)), normB, this.ledMatB);
    
    // Assembly zone sensor
    this.sensMerge = spawnSensor(new THREE.Vector3(0, 0, 1.2), new THREE.Vector3(0, 0, -1), this.ledMatMerge);
  }
  
  createStackLight() {
    this.stackLight = new THREE.Group();
    this.stackLight.position.set(-2.5, 0, -2.0);
    
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.1), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7 }));
    post.position.y = 1.05;
    post.castShadow = true;
    this.stackLight.add(post);
    
    this.lensRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.1, emissive: 0x000000 });
    this.lensYellow = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.1, emissive: 0x000000 });
    this.lensGreen = new THREE.MeshStandardMaterial({ color: 0x12b76a, roughness: 0.1, emissive: 0x12b76a });
    
    const spawnLens = (y, mat) => {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.15), mat);
      lens.position.y = y;
      this.stackLight.add(lens);
    };
    
    spawnLens(2.2, this.lensRed);
    spawnLens(2.05, this.lensYellow);
    spawnLens(1.9, this.lensGreen);
    
    this.scene.add(this.stackLight);
  }
  
  // High-fidelity White 6-DOF Industrial Robot Arm with circular capping gripper
  createCappingRobot() {
    this.roboticArm = new THREE.Group();
    this.roboticArm.position.set(0.0, 0.8, -1.35); // Positioned safely outside the wide exit conveyor belt, centered at X=0.0
    
    const whitePaint = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.2 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.2 });
    const darkJoint = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    
    // Axis 1: Base rotator
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.3, 24), darkJoint);
    base.castShadow = true;
    this.roboticArm.add(base);
    
    this.a1 = new THREE.Group();
    this.a1.position.y = 0.15;
    
    const a1Column = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.5), whitePaint);
    a1Column.position.y = 0.25;
    a1Column.castShadow = true;
    this.a1.add(a1Column);
    
    // Axis 2: Shoulder Pitch
    this.a2 = new THREE.Group();
    this.a2.position.set(0, 0.5, 0);
    
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.42, 16), darkJoint);
    shoulder.rotation.z = Math.PI / 2;
    this.a2.add(shoulder);
    
    const lowerArm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.25), whitePaint);
    lowerArm.position.y = 0.625;
    lowerArm.castShadow = true;
    this.a2.add(lowerArm);
    
    // Axis 3: Elbow Pitch
    this.a3 = new THREE.Group();
    this.a3.position.set(0, 1.25, 0);
    
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 16), darkJoint);
    elbow.rotation.z = Math.PI / 2;
    this.a3.add(elbow);
    
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 1.0), whitePaint);
    upperArm.position.y = 0.5;
    upperArm.castShadow = true;
    this.a3.add(upperArm);
    
    // Axis 4: Wrist Roll
    this.a4 = new THREE.Group();
    this.a4.position.set(0, 1.0, 0);
    const wristRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2), darkJoint);
    wristRoll.position.y = 0.1;
    this.a4.add(wristRoll);
    
    // Axis 5: Wrist Pitch
    this.a5 = new THREE.Group();
    this.a5.position.set(0, 0.2, 0);
    const wristPitch = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), darkJoint);
    this.a5.add(wristPitch);
    
    // Axis 6: Tool Rotate / Capper Tool
    this.a6 = new THREE.Group();
    this.a6.position.set(0, 0.1, 0);
    
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06), steelMat);
    flange.position.y = 0.03;
    this.a6.add(flange);
    
    const brassNipple = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08), brassMat);
    brassNipple.position.y = 0.1;
    this.a6.add(brassNipple);
    
    const capperHead = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16), darkJoint);
    capperHead.position.y = 0.18;
    this.a6.add(capperHead);
    
    const suctionCup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.15, 16, 1, true), rubberMat);
    suctionCup.position.y = 0.28;
    this.a6.add(suctionCup);
    
    // Assemble arm
    this.a5.add(this.a6);
    this.a4.add(this.a5);
    this.a3.add(this.a4);
    this.a2.add(this.a3);
    this.a1.add(this.a2);
    this.roboticArm.add(this.a1);
    
    this.scene.add(this.roboticArm);
    this.setRobotPose('home');
  }
  
  // Analytical Inverse Kinematics solver to align tool tip and keep capper vertical
  solveIK(tx, ty, tz) {
    const basePos = new THREE.Vector3(0.0, 0.8, -1.35);
    const Y_shoulder = basePos.y + 0.8; // Shoulder joint center
    
    const dx = tx - basePos.x;
    const dz = tz - basePos.z;
    
    // 1. Base rotation (a1)
    const angleY = Math.atan2(dz, dx);
    this.a1.rotation.y = -angleY - Math.PI / 2;
    
    // Radial distance R and vertical height H relative to shoulder
    const R = Math.sqrt(dx*dx + dz*dz);
    const H = ty - Y_shoulder;
    
    // Link lengths
    const L1 = 1.25;
    const L2 = 1.0;
    
    // Clamp target within arm reach
    let D = Math.sqrt(R*R + H*H);
    if (D > L1 + L2) D = L1 + L2 - 0.001;
    if (D < Math.abs(L1 - L2)) D = Math.abs(L1 - L2) + 0.001;
    
    // Cosine rule for elbow joint (a3)
    const cos_elbow = (D*D - L1*L1 - L2*L2) / (2 * L1 * L2);
    const elbow_angle = Math.acos(Math.max(-1, Math.min(1, cos_elbow)));
    this.a3.rotation.z = -elbow_angle; // Elbow-up configuration
    
    // Cosine rule for shoulder joint (a2)
    const alpha = Math.atan2(H, R);
    const cos_beta = (L1*L1 + D*D - L2*L2) / (2 * L1 * D);
    const beta = Math.acos(Math.max(-1, Math.min(1, cos_beta)));
    this.a2.rotation.z = Math.PI / 2 - (alpha + beta);
    
    // Wrist joint (a5) compensation to keep toolhead perfectly vertical
    this.a5.rotation.z = -(this.a2.rotation.z + this.a3.rotation.z);
  }
  
  setRobotPose(pose) {
    if (pose === 'home') {
      this.solveIK(0.0, 2.2, -0.8);
    }
  }
  
  createCrossPusher() {
    this.crossPusher = new THREE.Group();
    this.crossPusher.position.set(0, 0.8, -2.5); // Positioned behind the Cap conveyor end
    
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc8d1e0, metalness: 0.6 });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.1 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8 });
    
    const cylinder = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.8), bodyMat);
    cylinder.position.z = -0.4;
    cylinder.castShadow = true;
    this.crossPusher.add(cylinder);
    
    this.pusherShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8), shaftMat);
    this.pusherShaft.rotation.x = Math.PI / 2;
    this.crossPusher.add(this.pusherShaft);
    
    this.pusherHead = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.1), headMat);
    this.pusherHead.position.set(0, 0, 0.45);
    this.pusherHead.castShadow = true;
    this.crossPusher.add(this.pusherHead);
    
    this.scene.add(this.crossPusher);
    this.updateActiveMergeMechanism();
  }
  
  createReceivingBin() {
    this.receivingBin = new THREE.Group();
    this.receivingBin.position.set(14.85, 0.0, 0.0); // Placed at the end of the exit conveyor (X=14)
    
    // Materials
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.15 }); // Brushed aluminum profile
    const acrylicMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.35,
      transmission: 0.9,
      roughness: 0.05,
      metalness: 0.1,
      thickness: 0.05,
      side: THREE.DoubleSide
    }); // Transparent Cyan Polycarbonate
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }); // Dark steel base plate
    const warningMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.3, roughness: 0.2 }); // Amber alert trim
    
    // Bin dimensions
    const width = 1.6;
    const height = 0.85;
    const depth = 1.6;
    const frameSize = 0.06;
    const bottomThickness = 0.06;
    
    // 1. Bottom base plate
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(width, bottomThickness, depth), baseMat);
    bottom.position.y = bottomThickness / 2;
    bottom.receiveShadow = true;
    bottom.castShadow = true;
    this.receivingBin.add(bottom);
    
    // 2. Vertical Corner Pillars (4 Aluminum Columns)
    const buildColumn = (x, z) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(frameSize, height, frameSize), frameMat);
      col.position.set(x, height / 2, z);
      col.castShadow = true;
      this.receivingBin.add(col);
    };
    
    const colX = width / 2 - frameSize / 2;
    const colZ = depth / 2 - frameSize / 2;
    buildColumn(-colX, -colZ);
    buildColumn(colX, -colZ);
    buildColumn(-colX, colZ);
    buildColumn(colX, colZ);
    
    // 3. Top Rim Beams (4 Aluminum Horizontals)
    const topL = new THREE.Mesh(new THREE.BoxGeometry(frameSize, frameSize, depth), frameMat);
    topL.position.set(-colX, height - frameSize / 2, 0);
    topL.castShadow = true;
    this.receivingBin.add(topL);
    
    const topR = new THREE.Mesh(new THREE.BoxGeometry(frameSize, frameSize, depth), frameMat);
    topR.position.set(colX, height - frameSize / 2, 0);
    topR.castShadow = true;
    this.receivingBin.add(topR);
    
    const topB = new THREE.Mesh(new THREE.BoxGeometry(width - frameSize * 2, frameSize, frameSize), frameMat);
    topB.position.set(0, height - frameSize / 2, -colZ);
    topB.castShadow = true;
    this.receivingBin.add(topB);
    
    const topF = new THREE.Mesh(new THREE.BoxGeometry(width - frameSize * 2, frameSize, frameSize), frameMat);
    topF.position.set(0, height - frameSize / 2, colZ);
    topF.castShadow = true;
    this.receivingBin.add(topF);
    
    // 4. Transparent Acrylic Side Panels (Clearly visible interior!)
    const panelHeight = height - frameSize - bottomThickness;
    const panelY = bottomThickness + panelHeight / 2;
    
    // Left Panel
    const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.015, panelHeight, depth - frameSize * 2), acrylicMat);
    panelL.position.set(-colX, panelY, 0);
    this.receivingBin.add(panelL);
    
    // Right Panel
    const panelR = new THREE.Mesh(new THREE.BoxGeometry(0.015, panelHeight, depth - frameSize * 2), acrylicMat);
    panelR.position.set(colX, panelY, 0);
    this.receivingBin.add(panelR);
    
    // Back Panel
    const panelB = new THREE.Mesh(new THREE.BoxGeometry(width - frameSize * 2, panelHeight, 0.015), acrylicMat);
    panelB.position.set(0, panelY, -colZ);
    this.receivingBin.add(panelB);
    
    // Front Panel
    const panelF = new THREE.Mesh(new THREE.BoxGeometry(width - frameSize * 2, panelHeight, 0.015), acrylicMat);
    panelF.position.set(0, panelY, colZ);
    this.receivingBin.add(panelF);
    
    // 5. Bright safety amber warning stripes on the top corners
    const buildWarningTrim = (x, z) => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(frameSize + 0.01, 0.08, frameSize + 0.01), warningMat);
      trim.position.set(x, height - 0.04, z);
      this.receivingBin.add(trim);
    };
    buildWarningTrim(-colX, -colZ);
    buildWarningTrim(colX, -colZ);
    buildWarningTrim(-colX, colZ);
    buildWarningTrim(colX, colZ);
    
    // 6. Label decal on the front
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 120);
    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OUTPUT BIN', 128, 50);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('CLEAR ACRYLIC', 128, 90);
    
    const labelSprite = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.25),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), side: THREE.DoubleSide })
    );
    labelSprite.position.set(width / 2 + 0.01, height * 0.5, 0);
    labelSprite.rotation.y = Math.PI / 2;
    this.receivingBin.add(labelSprite);
    
    this.scene.add(this.receivingBin);
  }
  
  updateActiveMergeMechanism() {
    if (this.mergeType === 'robot') {
      this.roboticArm.visible = true;
      this.crossPusher.visible = false;
    } else {
      this.roboticArm.visible = false;
      this.crossPusher.visible = true;
    }
  }
  
  spawnBoxA() {
    // Bottle component
    this.boxA = new THREE.Group();
    
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 1.0, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0, transparent: true, opacity: 0.4, transmission: 0.9, roughness: 0.1, thickness: 0.08
      })
    );
    body.position.y = 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    this.boxA.add(body);
    
    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.31, 0.75, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e6ff1, roughness: 0.1, metalness: 0.1 })
    );
    liquid.position.y = 0.375;
    this.boxA.add(liquid);
    
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 12), body.material);
    neck.position.y = 1.05;
    this.boxA.add(neck);
    
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 0.15, 16), body.material);
    shoulder.position.y = 0.925;
    this.boxA.add(shoulder);
    
    this.progressA = 0.0;
    this.sensorATripped = false;
    this.triggerSensorLED('A', false);
    
    const startPt = this.curveA.getPointAt(0);
    this.boxA.position.copy(startPt);
    this.scene.add(this.boxA);
  }
  
  spawnBoxB() {
    // Red Bottle Cap
    this.boxB = new THREE.Group();
    
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.6 })
    );
    cap.castShadow = true;
    this.boxB.add(cap);
    
    this.progressB = 0.0;
    this.sensorBTripped = false;
    this.triggerSensorLED('B', false);
    
    const startPt = this.curveB.getPointAt(0);
    this.boxB.position.copy(startPt);
    this.scene.add(this.boxB);
  }
  
  setStackStatus(status) {
    this.lensRed.emissive.setHex(0x000000);
    this.lensYellow.emissive.setHex(0x000000);
    this.lensGreen.emissive.setHex(0x000000);
    
    if (status === 'run') this.lensGreen.emissive.setHex(0x12b76a);
    else if (status === 'idle') this.lensYellow.emissive.setHex(0xf59e0b);
    else if (status === 'fault') this.lensRed.emissive.setHex(0xef4444);
  }
  
  resetSimulationState() {
    if (this.boxA) this.scene.remove(this.boxA);
    if (this.boxB) this.scene.remove(this.boxB);
    
    this.mergedProducts.forEach(p => this.scene.remove(p));
    this.mergedProducts = [];
    
    this.progressExitList.forEach(item => this.scene.remove(item.mesh));
    this.progressExitList = [];
    
    this.particles.forEach(p => this.scene.remove(p));
    this.particles = [];
    
    this.billboards.forEach(b => this.scene.remove(b));
    this.billboards = [];
    
    this.spawnBoxA();
    this.spawnBoxB();
    
    this.capPicked = false;
    this.mergeInProgress = false;
    this.mergeProgress = 0.0;
    this.robotState = 'idle';
    this.pusherState = 'idle';
    this.setRobotPose('home');
    
    this.pusherShaft.position.z = 0;
    this.pusherHead.position.z = 0.45;
    
    this.setStackStatus('idle');
  }
  
  triggerCrash() {
    this.setStackStatus('fault');
    const crashPos = new THREE.Vector3(0, 1.0, 0.5);
    this.createCrashExplosion(crashPos);
    
    if (this.boxA) { this.scene.remove(this.boxA); this.boxA = null; }
    if (this.boxB) { this.scene.remove(this.boxB); this.boxB = null; }
  }
  
  triggerStuck() {
    this.setStackStatus('fault');
    let stuckPos = new THREE.Vector3(0, 1.2, 0.5);
    if (this.sensorATripped && this.boxA) stuckPos.copy(this.boxA.position);
    else if (this.sensorBTripped && this.boxB) stuckPos.copy(this.boxB.position);
    
    this.createFloatingText("STUCK!", stuckPos, 0xf59e0b);
  }
  
  createCrashExplosion(pos) {
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xef4444 : 0xf59e0b,
        transparent: true,
        opacity: 0.9
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mat);
      mesh.position.copy(pos);
      
      mesh.userData = {
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.14,
          (Math.random() * 0.1) + 0.06,
          (Math.random() - 0.5) * 0.14
        ),
        life: 1.0,
        decay: Math.random() * 0.03 + 0.015
      };
      this.scene.add(mesh);
      this.particles.push(mesh);
    }
    this.createFloatingText("CRASH!", pos, 0xef4444);
  }
  
  createFloatingText(text, pos, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 36px Outfit';
    ctx.fillStyle = '#' + new THREE.Color(colorHex).getHexString();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 32);
    
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
    sprite.position.copy(pos).y += 1.0;
    sprite.scale.set(2.4, 0.6, 1);
    sprite.userData = { vel: new THREE.Vector3(0, 0.025, 0), life: 1.0, decay: 0.02 };
    
    this.scene.add(sprite);
    this.billboards.push(sprite);
  }
  
  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();
    
    if (this.isPaused) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    
    const delta = this.speedMultiplier;
    
    // 1. Move Modular Chain Belt links (Physical scrolling)
    const beltSpeed = 0.003 * delta;
    if (this.motorA && !this.mergeInProgress) {
      this.beltLinksA.forEach(link => {
        link.progress += beltSpeed;
        if (link.progress >= 1.0) link.progress -= 1.0;
        const pt = this.curveA.getPointAt(link.progress);
        link.mesh.position.copy(pt).y -= 0.01;
        const tan = this.curveA.getTangentAt(link.progress);
        link.mesh.lookAt(pt.clone().add(tan));
      });
    }
    
    if (this.motorB && !this.mergeInProgress) {
      this.beltLinksB.forEach(link => {
        link.progress += beltSpeed;
        if (link.progress >= 1.0) link.progress -= 1.0;
        const pt = this.curveB.getPointAt(link.progress);
        link.mesh.position.copy(pt).y -= 0.01;
        const tan = this.curveB.getTangentAt(link.progress);
        link.mesh.lookAt(pt.clone().add(tan));
      });
    }
    
    if (this.motorA) {
      this.beltLinksExit.forEach(link => {
        link.progress += beltSpeed;
        if (link.progress >= 1.0) link.progress -= 1.0;
        const pt = this.curveExit.getPointAt(link.progress);
        link.mesh.position.copy(pt).y -= 0.01;
        const tan = this.curveExit.getTangentAt(link.progress);
        link.mesh.lookAt(pt.clone().add(tan));
      });
    }
    
    // 2. Move Bottle along Curve A
    if (this.boxA) {
      if (this.motorA && !this.sensorATripped && !this.mergeInProgress) {
        this.progressA += 0.003 * delta;
        if (this.progressA >= 0.95) {
          this.progressA = 0.95;
          this.sensorATripped = true;
          this.triggerSensorLED('A', true);
        }
        
        const pt = this.curveA.getPointAt(this.progressA);
        this.boxA.position.copy(pt);
      }
      
      // Slide bottle to center position during robotic pick & place
      if (this.mergeInProgress && this.mergeType === 'robot' && this.robotState === 'moving_to_bottle') {
        if (this.progressA < 1.0) {
          this.progressA += 0.012 * delta;
          if (this.progressA > 1.0) this.progressA = 1.0;
          const pt = this.curveA.getPointAt(this.progressA);
          this.boxA.position.copy(pt);
        }
      }
    }
    
    // 3. Move Red Cap along Curve B
    if (this.boxB) {
      if (this.motorB && !this.sensorBTripped && !this.mergeInProgress) {
        this.progressB += 0.003 * delta;
        if (this.progressB >= 0.95) {
          this.progressB = 0.95;
          this.sensorBTripped = true;
          this.triggerSensorLED('B', true);
        }
        
        const pt = this.curveB.getPointAt(this.progressB);
        this.boxB.position.copy(pt);
      }
    }
    
    // 4. Actuator Trigger
    if (this.mergeActuator && !this.mergeInProgress) {
      this.mergeInProgress = true;
      this.mergeProgress = 0.0;
      this.sensorMergeTripped = true;
      this.triggerSensorLED('merge', true);
      
      if (this.mergeType === 'robot') {
        this.robotState = 'moving_to_cap';
      } else {
        this.pusherState = 'pushing';
        if (this.boxA) this.boxA.position.copy(this.curveA.getPointAt(1.0));
      }
    }
    
    if (this.mergeInProgress) {
      this.animateMergeSequence(delta);
    }
    
    // 5. Move finished Capped Bottles along Exit Curve
    for (let i = this.progressExitList.length - 1; i >= 0; i--) {
      const item = this.progressExitList[i];
      if (this.motorA) {
        item.progress += 0.0038 * delta;
        if (item.progress >= 1.08) {
          this.scene.remove(item.mesh);
          this.progressExitList.splice(i, 1);
        } else if (item.progress >= 1.0) {
          // Drop physics into receiving bin
          const t = (item.progress - 1.0) / 0.08;
          item.mesh.position.x = 14.0 + t * 0.85;
          item.mesh.position.y = 0.8 - t * t * 0.65;
          item.mesh.position.z = 0.0;
          item.mesh.rotation.z = -t * 0.45;
        } else {
          const pt = this.curveExit.getPointAt(item.progress);
          item.mesh.position.copy(pt);
          item.mesh.rotation.set(0, 0, 0); // Keep upright on belt
        }
      }
    }
    
    // 6. Update FX
    this.animateFX();
    
    this.renderer.render(this.scene, this.camera);
  }
  
  animateMergeSequence(delta) {
    this.mergeProgress += 0.0085 * delta;
    
    if (this.mergeType === 'robot') {
      this.animateRobotCapper(delta);
    } else {
      this.animateCrossPusher(delta);
    }
  }
  
  animateRobotCapper(delta) {
    const t = this.mergeProgress;
    let tx = 0.0, ty = 2.2, tz = -0.8; // Home target matching base Pos (0.0, 0.8, -1.35)
    
    const ptB_sensor = this.curveB.getPointAt(0.95);
    const aboveCap = new THREE.Vector3(ptB_sensor.x, 1.81, ptB_sensor.z);
    const touchCap = new THREE.Vector3(ptB_sensor.x, 1.21, ptB_sensor.z);
    const aboveBottle = new THREE.Vector3(0.0, 3.26, 0.5); // Clear height above bottle neck
    const touchBottle = new THREE.Vector3(0.0, 2.66, 0.5); // Placement height (y=2.66)
    
    // Easing helper
    const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    
    if (this.robotState === 'moving_to_cap') {
      const step = Math.min(t * 2.2, 1.0);
      const homePos = new THREE.Vector3(0.0, 2.2, -0.8);
      
      const easedStep = ease(step);
      if (easedStep < 0.7) {
        const s = easedStep / 0.7;
        tx = THREE.MathUtils.lerp(homePos.x, aboveCap.x, s);
        ty = THREE.MathUtils.lerp(homePos.y, aboveCap.y, s);
        tz = THREE.MathUtils.lerp(homePos.z, aboveCap.z, s);
      } else {
        const s = (easedStep - 0.7) / 0.3;
        tx = aboveCap.x;
        ty = THREE.MathUtils.lerp(aboveCap.y, touchCap.y, s);
        tz = aboveCap.z;
      }
      
      this.solveIK(tx, ty, tz);
      
      if (step >= 1.0) {
        this.robotState = 'picking';
        this.mergeProgress = 0;
      }
    }
    else if (this.robotState === 'picking') {
      const step = Math.min(this.mergeProgress * 4.0, 1.0);
      const easedStep = ease(step);
      
      if (easedStep < 0.35) {
        tx = touchCap.x; ty = touchCap.y; tz = touchCap.z;
        if (!this.capPicked) {
          this.capPicked = true;
          if (this.boxB) {
            this.a6.add(this.boxB);
            this.boxB.position.set(0, 0.35, 0); // Nest exactly inside suction cup (bottom at 0.35)
            this.boxB.rotation.set(0, 0, 0);
          }
        }
      } else {
        const s = (easedStep - 0.35) / 0.65;
        tx = touchCap.x;
        ty = THREE.MathUtils.lerp(touchCap.y, aboveCap.y, s);
        tz = touchCap.z;
      }
      
      this.solveIK(tx, ty, tz);
      
      if (step >= 1.0) {
        this.robotState = 'moving_to_bottle';
        this.mergeProgress = 0;
      }
    }
    else if (this.robotState === 'moving_to_bottle') {
      const step = Math.min(this.mergeProgress * 1.8, 1.0);
      const easedStep = ease(step);
      
      if (easedStep < 0.7) {
        const s = easedStep / 0.7;
        tx = THREE.MathUtils.lerp(aboveCap.x, aboveBottle.x, s);
        ty = THREE.MathUtils.lerp(aboveCap.y, aboveBottle.y, s);
        tz = THREE.MathUtils.lerp(aboveCap.z, aboveBottle.z, s);
      } else {
        const s = (easedStep - 0.7) / 0.3;
        tx = aboveBottle.x;
        ty = THREE.MathUtils.lerp(aboveBottle.y, touchBottle.y, s);
        tz = aboveBottle.z;
      }
      
      this.solveIK(tx, ty, tz);
      
      if (step >= 1.0) {
        this.robotState = 'placing';
        this.mergeProgress = 0;
      }
    }
    else if (this.robotState === 'placing') {
      const step = Math.min(this.mergeProgress * 3.0, 1.0);
      
      if (step < 0.5) {
        tx = touchBottle.x; ty = touchBottle.y; tz = touchBottle.z;
        const s = step / 0.5;
        this.a6.rotation.y = s * Math.PI * 2.0; // Realistic capping screw rotation
      } else {
        if (this.capPicked) {
          this.capPicked = false;
          this.assembleProduct();
        }
        const s = (step - 0.5) / 0.5;
        const easedS = ease(s);
        tx = touchBottle.x;
        ty = THREE.MathUtils.lerp(touchBottle.y, aboveBottle.y, easedS);
        tz = touchBottle.z;
        this.a6.rotation.y = 0;
      }
      
      this.solveIK(tx, ty, tz);
      
      if (step >= 1.0) {
        this.robotState = 'returning';
        this.mergeProgress = 0;
      }
    }
    else if (this.robotState === 'returning') {
      const step = Math.min(this.mergeProgress * 2.0, 1.0);
      const easedStep = ease(step);
      const homePos = new THREE.Vector3(0.0, 2.2, -0.8);
      
      tx = THREE.MathUtils.lerp(aboveBottle.x, homePos.x, easedStep);
      ty = THREE.MathUtils.lerp(aboveBottle.y, homePos.y, easedStep);
      tz = THREE.MathUtils.lerp(aboveBottle.z, homePos.z, easedStep);
      
      this.solveIK(tx, ty, tz);
      
      if (step >= 1.0) {
        this.robotState = 'idle';
        this.mergeInProgress = false;
        if (this.onCycleCompleted) this.onCycleCompleted();
      }
    }
  }
  
  animateCrossPusher(delta) {
    if (this.pusherState === 'pushing') {
      const step = Math.min(this.mergeProgress * 3, 1.0);
      const startPt = this.curveB.getPointAt(0.95);
      const stroke = THREE.MathUtils.lerp(0, 1.0, step); // Correct stroke distance from z=-0.5 to z=0.5
      this.pusherShaft.position.z = stroke / 2;
      this.pusherHead.position.z = 0.45 + stroke;
      
      if (this.boxB) {
        this.boxB.position.z = startPt.z + stroke;
      }
      
      if (step >= 1.0) {
        this.assembleProduct();
        this.pusherState = 'retracting';
        this.mergeProgress = 0;
      }
    }
    else if (this.pusherState === 'retracting') {
      const step = Math.min(this.mergeProgress * 3.0, 1.0);
      const stroke = THREE.MathUtils.lerp(1.0, 0, step);
      this.pusherShaft.position.z = stroke / 2;
      this.pusherHead.position.z = 0.45 + stroke;
      
      if (step >= 1.0) {
        this.pusherState = 'idle';
        this.mergeInProgress = false;
        if (this.onCycleCompleted) this.onCycleCompleted();
      }
    }
  }
  
  assembleProduct() {
    if (this.boxB) { this.scene.remove(this.boxB); this.boxB = null; }
    if (this.boxA) { this.scene.remove(this.boxA); this.boxA = null; }
    
    // Create new composite Capped Bottle mesh
    const cappedBottle = new THREE.Group();
    
    // Glass Body
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 1.0, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0, transparent: true, opacity: 0.4, transmission: 0.9, roughness: 0.1, thickness: 0.08
      })
    );
    body.position.y = 0.5;
    body.castShadow = true;
    cappedBottle.add(body);
    
    // Inner liquid
    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.31, 0.75, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e6ff1, roughness: 0.1 })
    );
    liquid.position.y = 0.375;
    cappedBottle.add(liquid);
    
    // Neck
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.3, 12),
      body.material
    );
    neck.position.y = 1.05;
    cappedBottle.add(neck);
    
    // Shoulder
    const shoulder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.34, 0.15, 16),
      body.material
    );
    shoulder.position.y = 0.925;
    cappedBottle.add(shoulder);
    
    // Locked Green Cap
    const successCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0x12b76a, roughness: 0.3, metalness: 0.6 })
    );
    successCap.position.y = 1.2;
    successCap.castShadow = true;
    cappedBottle.add(successCap);
    
    cappedBottle.position.set(0, 0.8, 0.5);
    this.scene.add(cappedBottle);
    
    this.progressExitList.push({ mesh: cappedBottle, progress: 0.0 });
    this.createFloatingText("SUCCESS!", new THREE.Vector3(0, 1.5, 0.5), 0x12b76a);
    
    setTimeout(() => {
      this.sensorMergeTripped = false;
      this.triggerSensorLED('merge', false);
    }, 1200);
  }
  
  triggerSensorLED(sensor, state) {
    if (sensor === 'A') {
      this.ledMatA.color.setHex(state ? 0xef4444 : 0x12b76a);
      this.sensA.beamMat.color.setHex(state ? 0xef4444 : 0x12b76a);
      this.sensA.beamMat.opacity = state ? 0.35 : 0.15;
    } else if (sensor === 'B') {
      this.ledMatB.color.setHex(state ? 0xef4444 : 0x12b76a);
      this.sensB.beamMat.color.setHex(state ? 0xef4444 : 0x12b76a);
      this.sensB.beamMat.opacity = state ? 0.35 : 0.15;
    } else if (sensor === 'merge') {
      this.ledMatMerge.color.setHex(state ? 0xf59e0b : 0x12b76a);
      this.sensMerge.beamMat.color.setHex(state ? 0xf59e0b : 0x12b76a);
      this.sensMerge.beamMat.opacity = state ? 0.35 : 0.15;
    }
    this.updateSensorLEDBindings();
  }
  
  updateSensorLEDBindings() {
    const dotA = document.getElementById('dot-a');
    const dotB = document.getElementById('dot-b');
    const dotM = document.getElementById('dot-merge');
    
    if (dotA) dotA.className = 'sensor-dot' + (this.sensorATripped ? ' tripped' : '');
    if (dotB) dotB.className = 'sensor-dot' + (this.sensorBTripped ? ' tripped' : '');
    if (dotM) dotM.className = 'sensor-dot' + (this.sensorMergeTripped ? ' merge' : '');
  }
  
  animateFX() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.position.add(p.userData.vel);
      p.userData.vel.y -= 0.005;
      p.userData.life -= p.userData.decay;
      p.material.opacity = p.userData.life;
      
      if (p.userData.life <= 0) {
        this.scene.remove(p);
        this.particles.splice(i, 1);
      }
    }
    
    for (let i = this.billboards.length - 1; i >= 0; i--) {
      const b = this.billboards[i];
      b.position.add(b.userData.vel);
      b.userData.life -= b.userData.decay;
      b.material.opacity = b.userData.life;
      
      if (b.userData.life <= 0) {
        this.scene.remove(b);
        this.billboards.splice(i, 1);
      }
    }
  }
  
  setConveyorAMotor(state) {
    this.motorA = !!state;
    const txt = document.getElementById('txt-a');
    const ico = document.getElementById('ico-a');
    if (txt) {
      txt.textContent = this.motorA ? 'RUNNING' : 'OFF';
      txt.style.color = this.motorA ? 'var(--green)' : 'var(--text-3)';
    }
    if (ico) {
      if (this.motorA) ico.classList.add('fa-spin');
      else ico.classList.remove('fa-spin');
    }
  }
  
  setConveyorBMotor(state) {
    this.motorB = !!state;
    const txt = document.getElementById('txt-b');
    const ico = document.getElementById('ico-b');
    if (txt) {
      txt.textContent = this.motorB ? 'RUNNING' : 'OFF';
      txt.style.color = this.motorB ? 'var(--green)' : 'var(--text-3)';
    }
    if (ico) {
      if (this.motorB) ico.classList.add('fa-spin');
      else ico.classList.remove('fa-spin');
    }
  }
  
  setMergeActuator(state) {
    this.mergeActuator = !!state;
  }
  
  setMergeMechanism(type) {
    this.mergeType = type;
    this.updateActiveMergeMechanism();
    const txt = document.getElementById('txt-mech');
    if (txt) {
      txt.textContent = type === 'robot' ? 'ROBOT 6-DOF' : 'CROSS PUSHER';
      txt.style.color = type === 'robot' ? 'var(--blue)' : 'var(--amber)';
    }
  }
  
  updateSpeeds(speed) {
    this.speedMultiplier = speed;
  }
}
