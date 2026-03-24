import { useEffect, useRef, useState, useCallback } from 'react';
import { 
  Play, 
  RotateCcw, 
  Pause, 
  Volume2, 
  VolumeX, 
  Trophy, 
  Heart, 
  Zap,
  Info
} from 'lucide-react';

// === CONSTANTS & TYPES ===

const GRID_WIDTH = 19;
const GRID_HEIGHT = 21;
const TILE_SIZE = 24;

// 0: Empty, 1: Wall, 2: Dot, 3: Power Pellet, 4: Ghost House/Gate
const ORIGINAL_MAZE = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,1],
  [1,3,1,1,2,1,1,1,2,1,2,1,1,1,2,1,1,3,1],
  [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1],
  [1,2,1,1,2,1,2,1,1,1,1,1,2,1,2,1,1,2,1],
  [1,2,2,2,2,1,2,2,2,1,2,2,2,1,2,2,2,2,1],
  [1,1,1,1,2,1,1,1,0,1,0,1,1,1,2,1,1,1,1],
  [0,0,0,1,2,1,0,0,0,0,0,0,0,1,2,1,0,0,0],
  [1,1,1,1,2,1,0,1,1,4,1,1,0,1,2,1,1,1,1],
  [0,0,0,0,2,0,0,1,0,0,0,1,0,0,2,0,0,0,0],
  [1,1,1,1,2,1,0,1,1,1,1,1,0,1,2,1,1,1,1],
  [0,0,0,1,2,1,0,0,0,0,0,0,0,1,2,1,0,0,0],
  [1,1,1,1,2,1,0,1,1,1,1,1,0,1,2,1,1,1,1],
  [1,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,1],
  [1,2,1,1,2,1,1,1,2,1,2,1,1,1,2,1,1,2,1],
  [1,3,2,1,2,2,2,2,2,0,2,2,2,2,2,1,2,3,1],
  [1,1,2,1,2,1,2,1,1,1,1,1,2,1,2,1,2,1,1],
  [1,2,2,2,2,1,2,2,2,1,2,2,2,1,2,2,2,2,1],
  [1,2,1,1,1,1,1,1,2,1,2,1,1,1,1,1,1,2,1],
  [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
];

type Point = { x: number; y: number };
type GhostState = 'chase' | 'scatter' | 'frightened';

interface Ghost {
  id: 'blinky' | 'pinky' | 'inky' | 'clyde';
  x: number;
  y: number;
  color: string;
  dir: Point;
  nextDir: Point;
  speed: number;
  state: GhostState;
  homeX: number;
  homeY: number;
}

interface GameState {
  score: number;
  highScore: number;
  lives: number;
  level: number;
  dotsEaten: number;
  totalDots: number;
  gameOver: boolean;
  gameWon: boolean;
  frightenedTimer: number;
  isPaused: boolean;
  isPlaying: boolean;
  fruitSpawned: boolean;
  fruitTimer: number;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [grid, setGrid] = useState<number[][]>([]);
  
  // Game state
  const [state, setState] = useState<GameState>({
    score: 0,
    highScore: localStorage.getItem('pacman-highscore') ? Number(localStorage.getItem('pacman-highscore')) : 5000,
    lives: 3,
    level: 1,
    dotsEaten: 0,
    totalDots: 0,
    gameOver: false,
    gameWon: false,
    frightenedTimer: 0,
    isPaused: false,
    isPlaying: false,
    fruitSpawned: false,
    fruitTimer: 0,
  });

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeSoundWaves, setActiveSoundWaves] = useState<number[]>(Array(12).fill(10));
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Entities state using refs for the game loop to avoid stale React closures
  const pacmanPos = useRef<Point>({ x: 9, y: 15 });
  const pacmanDir = useRef<Point>({ x: 0, y: 0 });
  const pacmanNextDir = useRef<Point>({ x: 0, y: 0 });
  const pacmanAngle = useRef<number>(0);
  const mouthOpen = useRef<number>(0.2);
  const mouthSpeed = useRef<number>(0.02);

  const ghosts = useRef<Ghost[]>([
    { id: 'blinky', x: 9, y: 9, color: '#FF0000', dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, speed: 0.08, state: 'chase', homeX: 17, homeY: 1 },
    { id: 'pinky', x: 9, y: 9, color: '#FFB8FF', dir: { x: 0, y: -1 }, nextDir: { x: 0, y: -1 }, speed: 0.08, state: 'chase', homeX: 1, homeY: 1 },
    { id: 'inky', x: 8, y: 9, color: '#00FFFF', dir: { x: -1, y: 0 }, nextDir: { x: -1, y: 0 }, speed: 0.075, state: 'chase', homeX: 17, homeY: 19 },
    { id: 'clyde', x: 10, y: 9, color: '#FFB852', dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, speed: 0.07, state: 'chase', homeX: 1, homeY: 19 },
  ]);

  const animationFrameId = useRef<number>(0);
  const lastUpdate = useRef<number>(0);

  // Sound Visualizer helper
  const triggerVisualSound = useCallback((intensity: number = 50) => {
    setActiveSoundWaves(prev => prev.map(() => Math.floor(Math.random() * intensity + 10)));
    
    if (soundEnabled) {
      if (!audioCtxRef.current) audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(intensity === 80 ? 300 : intensity === 30 ? 600 : 400, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.02, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    }
  }, [soundEnabled]);

  const resetEntities = useCallback(() => {
    pacmanPos.current = { x: 9, y: 15 };
    pacmanDir.current = { x: 0, y: 0 };
    pacmanNextDir.current = { x: 0, y: 0 };
    
    ghosts.current = [
      { id: 'blinky', x: 9, y: 9, color: '#FF0000', dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, speed: 0.08, state: 'chase', homeX: 17, homeY: 1 },
      { id: 'pinky', x: 9, y: 9, color: '#FFB8FF', dir: { x: 0, y: -1 }, nextDir: { x: 0, y: -1 }, speed: 0.08, state: 'chase', homeX: 1, homeY: 1 },
      { id: 'inky', x: 8, y: 9, color: '#00FFFF', dir: { x: -1, y: 0 }, nextDir: { x: -1, y: 0 }, speed: 0.075, state: 'chase', homeX: 17, homeY: 19 },
      { id: 'clyde', x: 10, y: 9, color: '#FFB852', dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, speed: 0.07, state: 'chase', homeX: 1, homeY: 19 },
    ];
  }, []);

  const initGame = useCallback(() => {
    const newGrid = ORIGINAL_MAZE.map(row => [...row]);
    let dotCount = 0;
    for (let r = 0; r < GRID_HEIGHT; r++) {
      for (let c = 0; c < GRID_WIDTH; c++) {
        if (newGrid[r][c] === 2 || newGrid[r][c] === 3) dotCount++;
      }
    }
    setGrid(newGrid);
    resetEntities();
    setState(prev => ({
      ...prev,
      score: 0,
      lives: 3,
      level: 1,
      dotsEaten: 0,
      totalDots: dotCount,
      gameOver: false,
      gameWon: false,
      frightenedTimer: 0,
      isPaused: false,
      isPlaying: true,
      fruitSpawned: false,
      fruitTimer: 0
    }));
  }, [resetEntities]);

  const nextLevel = useCallback(() => {
    const newGrid = ORIGINAL_MAZE.map(row => [...row]);
    let dotCount = 0;
    for (let r = 0; r < GRID_HEIGHT; r++) {
      for (let c = 0; c < GRID_WIDTH; c++) {
        if (newGrid[r][c] === 2 || newGrid[r][c] === 3) dotCount++;
      }
    }
    setGrid(newGrid);
    resetEntities();
    
    // Increase ghost speeds
    ghosts.current.forEach(g => {
      g.speed += 0.01;
    });

    setState(prev => ({
      ...prev,
      level: prev.level + 1,
      dotsEaten: 0,
      totalDots: dotCount,
      gameWon: false,
      frightenedTimer: 0,
      fruitSpawned: false,
      fruitTimer: 0
    }));
  }, [resetEntities]);

  // Movement Helpers
  const canMove = useCallback((x: number, y: number): boolean => {
    const gridX = Math.floor(x);
    const gridY = Math.floor(y);
    
    if (gridX < 0 || gridX >= GRID_WIDTH || gridY < 0 || gridY >= GRID_HEIGHT) return true; // tunnels
    
    const tile = grid[gridY][gridX];
    return tile !== 1 && tile !== 4; // Not wall and not gate (ghosts handle gate differently, let's keep it simple)
  }, [grid]);

  const canGhostMove = useCallback((x: number, y: number): boolean => {
    const gridX = Math.floor(x);
    const gridY = Math.floor(y);
    if (gridX < 0 || gridX >= GRID_WIDTH || gridY < 0 || gridY >= GRID_HEIGHT) return true;
    return grid[gridY][gridX] !== 1; // Ghosts can go through gates
  }, [grid]);

  // Handle Inputs
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!state.isPlaying || state.isPaused) return;

      switch(e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          pacmanNextDir.current = { x: 0, y: -1 };
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          pacmanNextDir.current = { x: 0, y: 1 };
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          pacmanNextDir.current = { x: -1, y: 0 };
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          pacmanNextDir.current = { x: 1, y: 0 };
          break;
        case 'p':
        case 'P':
          setState(prev => ({ ...prev, isPaused: !prev.isPaused }));
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state.isPlaying, state.isPaused]);

  // AI Logic for Ghosts
  const getDistance = (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1);

  const updateGhosts = useCallback(() => {
    ghosts.current.forEach(ghost => {
      // Find Target based on AI personality and state
      let targetX = ghost.homeX;
      let targetY = ghost.homeY;

      if (ghost.state === 'chase' && !state.frightenedTimer) {
        if (ghost.id === 'blinky') {
          targetX = pacmanPos.current.x;
          targetY = pacmanPos.current.y;
        } else if (ghost.id === 'pinky') {
          targetX = pacmanPos.current.x + pacmanDir.current.x * 4;
          targetY = pacmanPos.current.y + pacmanDir.current.y * 4;
        } else if (ghost.id === 'inky') {
          const blinky = ghosts.current.find(g => g.id === 'blinky')!;
          const vX = pacmanPos.current.x + pacmanDir.current.x * 2 - blinky.x;
          const vY = pacmanPos.current.y + pacmanDir.current.y * 2 - blinky.y;
          targetX = blinky.x + vX * 2;
          targetY = blinky.y + vY * 2;
        } else if (ghost.id === 'clyde') {
          const dist = getDistance(ghost.x, ghost.y, pacmanPos.current.x, pacmanPos.current.y);
          if (dist > 8) {
            targetX = pacmanPos.current.x;
            targetY = pacmanPos.current.y;
          } else {
            targetX = ghost.homeX;
            targetY = ghost.homeY;
          }
        }
      } else if (state.frightenedTimer) {
        targetX = Math.random() * GRID_WIDTH;
        targetY = Math.random() * GRID_HEIGHT;
      }

      // Find best next valid direction (not backwards, closest to target)
      const possibleDirs = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 }
      ];

      let bestDir = ghost.dir;
      let minDist = Infinity;

      // When centered on a tile, choose next turn
      const currentGridX = Math.floor(ghost.x);
      const currentGridY = Math.floor(ghost.y);
      const isCenteredX = Math.abs(ghost.x - currentGridX) < 0.1;
      const isCenteredY = Math.abs(ghost.y - currentGridY) < 0.1;

      if (isCenteredX && isCenteredY) {
        possibleDirs.forEach(d => {
          // Cannot turn 180 degrees
          if (d.x === -ghost.dir.x && d.y === -ghost.dir.y) return;

          const nextX = currentGridX + d.x;
          const nextY = currentGridY + d.y;

          if (canGhostMove(nextX, nextY)) {
            const dist = getDistance(nextX, nextY, targetX, targetY);
            if (dist < minDist) {
              minDist = dist;
              bestDir = d;
            }
          }
        });
        ghost.nextDir = bestDir;
      }

      ghost.dir = ghost.nextDir;
      ghost.x += ghost.dir.x * (state.frightenedTimer ? ghost.speed * 0.5 : ghost.speed);
      ghost.y += ghost.dir.y * (state.frightenedTimer ? ghost.speed * 0.5 : ghost.speed);

      // Wrap-around tunnels
      if (ghost.x < -1) ghost.x = GRID_WIDTH;
      if (ghost.x > GRID_WIDTH) ghost.x = -1;
    });
  }, [state.frightenedTimer, canGhostMove]);

  // Main Game Loop update
  const updateGame = useCallback((timestamp: number) => {
    if (!lastUpdate.current) lastUpdate.current = timestamp;
    const delta = timestamp - lastUpdate.current;
    lastUpdate.current = timestamp;

    if (state.isPaused || !state.isPlaying || state.gameOver || state.gameWon) {
      animationFrameId.current = requestAnimationFrame(updateGame);
      return;
    }

    // Decay visual sound equalizer
    setActiveSoundWaves(prev => prev.map(v => Math.max(10, v - delta * 0.05)));

    // Frightened Timer Countdown
    if (state.frightenedTimer > 0) {
      setState(prev => ({
        ...prev,
        frightenedTimer: Math.max(0, prev.frightenedTimer - delta)
      }));
    }

    // Fruit Timer Countdown
    if (state.fruitSpawned) {
      setState(prev => {
        const nextFruitTimer = Math.max(0, prev.fruitTimer - delta);
        return {
          ...prev,
          fruitTimer: nextFruitTimer,
          fruitSpawned: nextFruitTimer > 0
        };
      });
    }

    // Pac-man Movement
    const currentGridX = Math.floor(pacmanPos.current.x);
    const currentGridY = Math.floor(pacmanPos.current.y);
    const isCenteredX = Math.abs(pacmanPos.current.x - currentGridX) < 0.1;
    const isCenteredY = Math.abs(pacmanPos.current.y - currentGridY) < 0.1;

    if (isCenteredX && isCenteredY) {
      // Check if can turn into nextDir
      const nextX = currentGridX + pacmanNextDir.current.x;
      const nextY = currentGridY + pacmanNextDir.current.y;
      
      if (canMove(nextX, nextY)) {
        pacmanDir.current = pacmanNextDir.current;
      } else if (!canMove(currentGridX + pacmanDir.current.x, currentGridY + pacmanDir.current.y)) {
        pacmanDir.current = { x: 0, y: 0 }; // Stuck
      }
    }

    const pacSpeed = 0.1;
    pacmanPos.current.x += pacmanDir.current.x * pacSpeed;
    pacmanPos.current.y += pacmanDir.current.y * pacSpeed;

    // Wrap-around tunnels
    if (pacmanPos.current.x < -1) pacmanPos.current.x = GRID_WIDTH;
    if (pacmanPos.current.x > GRID_WIDTH) pacmanPos.current.x = -1;

    // Mouth animation
    mouthOpen.current += mouthSpeed.current;
    if (mouthOpen.current > 0.4 || mouthOpen.current < 0.05) {
      mouthSpeed.current = -mouthSpeed.current;
    }

    // Rotation angle
    if (pacmanDir.current.x === 1) pacmanAngle.current = 0;
    if (pacmanDir.current.x === -1) pacmanAngle.current = Math.PI;
    if (pacmanDir.current.y === 1) pacmanAngle.current = Math.PI / 2;
    if (pacmanDir.current.y === -1) pacmanAngle.current = Math.PI * 1.5;

    // Check collisions with dots
    const roundedX = Math.round(pacmanPos.current.x);
    const roundedY = Math.round(pacmanPos.current.y);

    if (roundedX >= 0 && roundedX < GRID_WIDTH && roundedY >= 0 && roundedY < GRID_HEIGHT) {
      const tile = grid[roundedY][roundedX];
      if (tile === 2) { // Normal Dot
        setGrid(prevGrid => {
          const newGrid = prevGrid.map(r => [...r]);
          newGrid[roundedY][roundedX] = 0;
          return newGrid;
        });
        setState(prev => ({
          ...prev,
          score: prev.score + 10,
          highScore: Math.max(prev.highScore, prev.score + 10),
          dotsEaten: prev.dotsEaten + 1,
          fruitSpawned: prev.dotsEaten + 1 === 50 ? true : prev.fruitSpawned, // Spawn at 50 dots
          fruitTimer: prev.dotsEaten + 1 === 50 ? 10000 : prev.fruitTimer,
        }));
        triggerVisualSound(20);
      } else if (tile === 3) { // Power Pellet
        setGrid(prevGrid => {
          const newGrid = prevGrid.map(r => [...r]);
          newGrid[roundedY][roundedX] = 0;
          return newGrid;
        });
        setState(prev => ({
          ...prev,
          score: prev.score + 50,
          highScore: Math.max(prev.highScore, prev.score + 50),
          dotsEaten: prev.dotsEaten + 1,
          frightenedTimer: 8000, // 8 seconds frightened
        }));
        triggerVisualSound(80);
      }
    }

    // Level complete condition
    if (state.totalDots > 0 && state.dotsEaten >= state.totalDots) {
      setState(prev => ({ ...prev, gameWon: true }));
      triggerVisualSound(90);
    }

    // Ghost movement and collision
    updateGhosts();

    ghosts.current.forEach(ghost => {
      const distToPac = getDistance(pacmanPos.current.x, pacmanPos.current.y, ghost.x, ghost.y);
      if (distToPac < 1.0) {
        if (state.frightenedTimer > 0) {
          // Eat ghost
          ghost.x = 9;
          ghost.y = 9;
          ghost.dir = { x: 0, y: -1 };
          setState(prev => ({
            ...prev,
            score: prev.score + 200,
            highScore: Math.max(prev.highScore, prev.score + 200)
          }));
          triggerVisualSound(70);
        } else {
          // Pac-man dies
          triggerVisualSound(100);
          resetEntities();
          setState(prev => {
            if (prev.lives <= 1) {
              localStorage.setItem('pacman-highscore', String(prev.highScore));
              return { ...prev, gameOver: true, lives: 0 };
            } else {
              return { ...prev, lives: prev.lives - 1 };
            }
          });
        }
      }
    });

    // Drawing Canvas
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Draw Walls, Dots, Power Pellets
        for (let r = 0; r < GRID_HEIGHT; r++) {
          for (let c = 0; c < GRID_WIDTH; c++) {
            const tile = grid[r][c];
            if (tile === 1) {
              ctx.fillStyle = '#1e3a8a'; // Dark blue walls
              ctx.fillRect(c * TILE_SIZE + 2, r * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            } else if (tile === 2) {
              ctx.fillStyle = '#ffb8ae'; // Yellowish dots
              ctx.beginPath();
              ctx.arc(c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + TILE_SIZE / 2, 3, 0, 2 * Math.PI);
              ctx.fill();
            } else if (tile === 3) {
              ctx.fillStyle = '#ffb8ae';
              ctx.beginPath();
              ctx.arc(c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + TILE_SIZE / 2, 8, 0, 2 * Math.PI);
              ctx.fill();
            } else if (tile === 4) {
              ctx.fillStyle = '#4b5563'; // Grey gate
              ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE + TILE_SIZE / 2 - 2, TILE_SIZE, 4);
            }
          }
        }

        // Fruit
        if (state.fruitSpawned) {
          ctx.fillStyle = '#ef4444'; // Red cherry fruit
          ctx.beginPath();
          ctx.arc(9 * TILE_SIZE + 12, 11 * TILE_SIZE + 12, 8, 0, 2 * Math.PI);
          ctx.fill();
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(9 * TILE_SIZE + 12, 11 * TILE_SIZE, 2, 6);
          
          // Check collection
          if (Math.abs(pacmanPos.current.x - 9) < 1 && Math.abs(pacmanPos.current.y - 11) < 1) {
            setState(prev => ({
              ...prev,
              score: prev.score + 500,
              highScore: Math.max(prev.highScore, prev.score + 500),
              fruitSpawned: false,
              fruitTimer: 0
            }));
            triggerVisualSound(60);
          }
        }

        // Draw Pac-man
        ctx.fillStyle = '#F4FF00';
        ctx.beginPath();
        ctx.arc(
          pacmanPos.current.x * TILE_SIZE + TILE_SIZE / 2,
          pacmanPos.current.y * TILE_SIZE + TILE_SIZE / 2,
          10,
          pacmanAngle.current + mouthOpen.current,
          pacmanAngle.current + 2 * Math.PI - mouthOpen.current
        );
        ctx.lineTo(pacmanPos.current.x * TILE_SIZE + TILE_SIZE / 2, pacmanPos.current.y * TILE_SIZE + TILE_SIZE / 2);
        ctx.fill();

        // Draw Ghosts
        ghosts.current.forEach(ghost => {
          const gColor = state.frightenedTimer > 0 ? (state.frightenedTimer < 2000 && Math.floor(timestamp / 200) % 2 === 0 ? '#FFFFFF' : '#0000FF') : ghost.color;
          
          ctx.fillStyle = gColor;
          ctx.beginPath();
          ctx.arc(ghost.x * TILE_SIZE + TILE_SIZE / 2, ghost.y * TILE_SIZE + TILE_SIZE / 2, 10, Math.PI, 0, false);
          ctx.lineTo(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 10, ghost.y * TILE_SIZE + TILE_SIZE / 2 + 10);
          
          // wavy bottom
          for (let i = 0; i < 3; i++) {
            ctx.lineTo(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 10 - i * 7, ghost.y * TILE_SIZE + TILE_SIZE / 2 + 12);
            ctx.lineTo(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 10 - (i + 1) * 7 + 3, ghost.y * TILE_SIZE + TILE_SIZE / 2 + 10);
          }
          ctx.lineTo(ghost.x * TILE_SIZE + TILE_SIZE / 2 - 10, ghost.y * TILE_SIZE + TILE_SIZE / 2 + 10);
          ctx.fill();

          // Eyes
          if (state.frightenedTimer === 0) {
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(ghost.x * TILE_SIZE + TILE_SIZE / 2 - 4, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 3, 3, 0, 2 * Math.PI);
            ctx.arc(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 4, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 3, 3, 0, 2 * Math.PI);
            ctx.fill();

            ctx.fillStyle = '#000000';
            ctx.beginPath();
            ctx.arc(ghost.x * TILE_SIZE + TILE_SIZE / 2 - 4 + ghost.dir.x * 2, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 3 + ghost.dir.y * 2, 1.5, 0, 2 * Math.PI);
            ctx.arc(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 4 + ghost.dir.x * 2, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 3 + ghost.dir.y * 2, 1.5, 0, 2 * Math.PI);
            ctx.fill();
          } else {
            // Frightened eyes
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(ghost.x * TILE_SIZE + TILE_SIZE / 2 - 5, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 2, 2, 2);
            ctx.fillRect(ghost.x * TILE_SIZE + TILE_SIZE / 2 + 3, ghost.y * TILE_SIZE + TILE_SIZE / 2 - 2, 2, 2);
          }
        });
      }
    }

    animationFrameId.current = requestAnimationFrame(updateGame);
  }, [state, grid, triggerVisualSound, resetEntities, updateGhosts, canMove]);

  useEffect(() => {
    if (grid.length > 0) {
      animationFrameId.current = requestAnimationFrame(updateGame);
    }
    return () => cancelAnimationFrame(animationFrameId.current);
  }, [grid, updateGame]);

  useEffect(() => {
    initGame();
  }, [initGame]);

  return (
    <div className="min-h-screen bg-slate-900 text-white font-mono flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Background Retro Grid Decorative */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:32px_32px]" />

      <div className="z-10 w-full max-w-4xl flex flex-col md:flex-row gap-8 items-center justify-center">
        {/* Sidebar Info & Controls */}
        <div className="flex flex-col gap-6 w-full max-w-xs bg-slate-800/80 p-6 rounded-2xl border border-slate-700 backdrop-blur-md shadow-2xl">
          <div className="flex items-center justify-between">
            <h1 className="text-3xl font-extrabold text-yellow-400 tracking-wider drop-shadow-[0_0_10px_rgba(250,204,21,0.5)]">
              PAC-MAN
            </h1>
            <button 
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-2 bg-slate-700 rounded-lg hover:bg-slate-600 transition-colors"
            >
              {soundEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
            </button>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-900/50 p-3 rounded-xl border border-slate-700/50">
              <span className="text-sm text-slate-400">Score</span>
              <span className="text-xl font-bold text-white">{state.score}</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/50 p-3 rounded-xl border border-slate-700/50">
              <span className="text-sm text-slate-400 flex items-center gap-1">
                <Trophy size={14} className="text-yellow-400" /> High
              </span>
              <span className="text-xl font-bold text-yellow-400">{state.highScore}</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/50 p-3 rounded-xl border border-slate-700/50">
              <span className="text-sm text-slate-400 flex items-center gap-1">
                <Heart size={14} className="text-red-500" /> Lives
              </span>
              <div className="flex gap-1">
                {Array.from({ length: state.lives }).map((_, i) => (
                  <div key={i} className="w-3.5 h-3.5 rounded-full bg-yellow-400 animate-pulse" />
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between bg-slate-900/50 p-3 rounded-xl border border-slate-700/50">
              <span className="text-sm text-slate-400">Level</span>
              <span className="text-xl font-bold text-cyan-400">{state.level}</span>
            </div>
          </div>

          <div className="bg-slate-900/50 p-4 rounded-xl space-y-2 border border-slate-700/50">
            <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">Sound Visualization</h3>
            <div className="flex items-end gap-1.5 h-12 justify-center">
              {activeSoundWaves.map((height, i) => (
                <div 
                  key={i} 
                  className="w-2 bg-cyan-400 rounded-t transition-all duration-75"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {!state.isPlaying ? (
              <button 
                onClick={initGame}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 font-bold rounded-xl text-white flex items-center justify-center gap-2 transition-transform active:scale-95 shadow-lg shadow-emerald-500/30"
              >
                <Play size={20} /> Play Classic
              </button>
            ) : (
              <div className="flex gap-2">
                <button 
                  onClick={() => setState(p => ({ ...p, isPaused: !p.isPaused }))}
                  className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 font-bold rounded-xl text-white flex items-center justify-center gap-2 transition-transform active:scale-95"
                >
                  {state.isPaused ? <Play size={20} /> : <Pause size={20} />}
                  {state.isPaused ? 'Resume' : 'Pause'}
                </button>
                <button 
                  onClick={initGame}
                  className="p-3 bg-slate-700 hover:bg-slate-600 rounded-xl transition-transform active:scale-95"
                >
                  <RotateCcw size={20} />
                </button>
              </div>
            )}
          </div>

          <div className="text-xs text-slate-400 flex flex-col gap-1.5">
            <span className="flex items-center gap-1 font-semibold text-slate-300"><Info size={12} /> Instructions:</span>
            <span>- Use Arrows/WASD to navigate.</span>
            <span>- Eat Power Pellets <Zap size={10} className="inline text-yellow-400" /> to weaken ghosts.</span>
            <span>- Clear the board of dots to advance!</span>
          </div>
        </div>

        {/* Game Canvas Box */}
        <div className="relative p-3 bg-slate-800 rounded-3xl border border-slate-700 shadow-[0_0_50px_rgba(0,0,0,0.5)]">
          <div className="absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-cyan-500 to-transparent" />
          
          <div className="relative overflow-hidden rounded-2xl bg-black flex items-center justify-center">
            {state.frightenedTimer > 0 && (
              <div className="absolute top-2 left-2 flex items-center gap-1 bg-blue-600 text-white text-xs px-2 py-1 rounded-md animate-pulse">
                <Zap size={12} /> FRIGHTENED ({Math.ceil(state.frightenedTimer / 1000)}s)
              </div>
            )}
            
            {state.fruitSpawned && (
              <div className="absolute top-2 right-2 bg-red-600 text-white text-xs px-2 py-1 rounded-md animate-bounce">
                🍒 FRUIT SPAWNED!
              </div>
            )}

            <canvas 
              ref={canvasRef} 
              width={GRID_WIDTH * TILE_SIZE} 
              height={GRID_HEIGHT * TILE_SIZE}
              className="block cursor-pointer focus:outline-none"
              tabIndex={0}
            />

            {/* Overlays */}
            {(state.gameOver || state.gameWon || state.isPaused || !state.isPlaying) && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center backdrop-blur-sm">
                {state.gameOver && (
                  <>
                    <h2 className="text-4xl font-extrabold text-red-500 mb-2 drop-shadow-[0_0_20px_rgba(239,68,68,0.5)]">
                      GAME OVER
                    </h2>
                    <p className="text-slate-400 mb-6">You ran out of lives!</p>
                  </>
                )}
                
                {state.gameWon && (
                  <>
                    <h2 className="text-4xl font-extrabold text-emerald-500 mb-2 drop-shadow-[0_0_20px_rgba(16,185,129,0.5)]">
                      VICTORY
                    </h2>
                    <p className="text-slate-400 mb-6">Cleared level {state.level}!</p>
                  </>
                )}

                {state.isPaused && (
                  <h2 className="text-4xl font-extrabold text-yellow-400 mb-6 drop-shadow-[0_0_20px_rgba(250,204,21,0.5)]">
                    PAUSED
                  </h2>
                )}

                {!state.isPlaying && (
                  <>
                    <h2 className="text-4xl font-extrabold text-yellow-400 mb-4 drop-shadow-[0_0_20px_rgba(250,204,21,0.5)]">
                      READY!
                    </h2>
                    <p className="text-slate-400 text-center text-sm max-w-xs mb-6">
                      Relive the 80s arcade magic. Eat the dots, avoid ghosts!
                    </p>
                  </>
                )}

                <button 
                  onClick={state.gameWon ? nextLevel : initGame}
                  className="px-6 py-3 bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold rounded-xl flex items-center gap-2 transition-transform active:scale-95 shadow-lg shadow-yellow-500/30"
                >
                  {state.gameWon ? 'Advance Level' : (state.isPaused ? 'Resume' : 'Play Again')}
                  <Play size={18} fill="currentColor" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
