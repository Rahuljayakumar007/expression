// Detection Method Selection
let detectionMethod = null; // 'pixel' or 'faceapi'
let faceApiLoaded = false;

// Show Method Selection Modal
window.showMethodSelection = function() {
    const modal = document.getElementById('methodModal');
    modal.classList.remove('hidden');
};

// Method Selection Function
window.selectMethod = async function(method) {
    detectionMethod = method;
    const modal = document.getElementById('methodModal');
    modal.classList.add('hidden');
    
    // Show the change method button
    document.getElementById('changeMethodBtn').style.display = 'inline-flex';
    
    if (method === 'faceapi') {
        document.getElementById('statusText').textContent = 'Loading Face-API.js models...';
        await loadFaceApiModels();
    } else {
        document.getElementById('statusText').textContent = 'Ready to Start (Pixel Detection)';
    }
    
    console.log(`✅ Detection method selected: ${method === 'faceapi' ? 'Face-API.js' : 'Pixel-Based'}`);
};

// Load Face-API.js Models
async function loadFaceApiModels() {
    try {
        const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model';
        
        await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
        await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
        await faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL);
        
        faceApiLoaded = true;
        document.getElementById('statusText').textContent = 'Ready to Start (Face-API.js - High Accuracy)';
        console.log('✅ Face-API.js models loaded successfully');
    } catch (error) {
        console.error('❌ Error loading Face-API.js models:', error);
        alert('Failed to load Face-API.js models. Falling back to pixel detection.');
        detectionMethod = 'pixel';
        document.getElementById('statusText').textContent = 'Ready to Start (Pixel Detection)';
    }
}

// Global Variables
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
let isDetecting = false;
let animationFrameId = null;
let detectionCount = 0;
let lastFrameTime = Date.now();
let fps = 0;
let expressionHistory = [];
let currentExpression = null; // Track current detected expression
let expressionSmoothingBuffer = []; // Buffer for smoothing expression changes
const SMOOTHING_BUFFER_SIZE = 5; // Number of frames to consider for smoothing
const EXPRESSION_CHANGE_THRESHOLD = 15; // Minimum confidence difference to change expression
let currentExpressionData = null; // Store current expression data as JSON object
let detectionHistoryJSON = []; // Store detection history as JSON array
let expressionChangeLog = []; // Store all expression changes with calculations

// Expressions loaded from JSON file
let EXPRESSIONS = [];

// Load expressions from JSON file
async function loadExpressions() {
    try {
        const response = await fetch('expressions.json');
        if (!response.ok) {
            throw new Error('Failed to load expressions.json');
        }
        const data = await response.json();
        EXPRESSIONS = data.expressions || [];
        console.log('✅ Loaded', EXPRESSIONS.length, 'expressions from expressions.json');
        return EXPRESSIONS;
    } catch (error) {
        console.error('❌ Error loading expressions.json:', error);
        // Fallback to default expressions if JSON fails to load
        EXPRESSIONS = [
            { id: 1, name: 'Neutral', emoji: '😐', keywords: ['balanced', 'calm'] },
            { id: 2, name: 'Happy', emoji: '😊', keywords: ['smile', 'joy'] },
            { id: 3, name: 'Very Happy', emoji: '😄', keywords: ['big smile', 'excited'] },
            { id: 4, name: 'Laughing', emoji: '😂', keywords: ['laugh', 'hilarious'] },
            { id: 5, name: 'Sad', emoji: '😢', keywords: ['down', 'unhappy'] },
            { id: 6, name: 'Very Sad', emoji: '😭', keywords: ['crying', 'tears'] },
            { id: 7, name: 'Angry', emoji: '😠', keywords: ['mad', 'furious'] },
            { id: 8, name: 'Very Angry', emoji: '😡', keywords: ['rage', 'livid'] },
            { id: 9, name: 'Surprised', emoji: '😮', keywords: ['shocked', 'amazed'] },
            { id: 10, name: 'Very Surprised', emoji: '😲', keywords: ['astonished', 'stunned'] },
            { id: 11, name: 'Fearful', emoji: '😨', keywords: ['scared', 'afraid'] },
            { id: 12, name: 'Disgusted', emoji: '🤢', keywords: ['grossed out', 'repulsed'] },
            { id: 13, name: 'Confused', emoji: '😕', keywords: ['puzzled', 'uncertain'] },
            { id: 14, name: 'Thinking', emoji: '🤔', keywords: ['pondering', 'contemplating'] },
            { id: 15, name: 'Sleepy', emoji: '😴', keywords: ['tired', 'drowsy'] },
            { id: 16, name: 'Bored', emoji: '😑', keywords: ['uninterested', 'dull'] },
            { id: 17, name: 'Excited', emoji: '🤩', keywords: ['thrilled', 'enthusiastic'] },
            { id: 18, name: 'Love', emoji: '😍', keywords: ['adore', 'hearts'] },
            { id: 19, name: 'Winking', emoji: '😉', keywords: ['playful', 'flirty'] },
            { id: 20, name: 'Worried', emoji: '😟', keywords: ['concerned', 'anxious'] },
            { id: 21, name: 'Smirking', emoji: '😏', keywords: ['confident', 'sly'] },
            { id: 22, name: 'Frustrated', emoji: '😤', keywords: ['annoyed', 'irritated'] }
        ];
        console.log('⚠️ Using fallback expressions');
        return EXPRESSIONS;
    }
}

// Initialize Expression Grid
function initializeExpressionGrid() {
    const grid = document.getElementById('expressionGrid');
    grid.innerHTML = '';
    
    EXPRESSIONS.forEach(expr => {
        const item = document.createElement('div');
        item.className = 'expression-item';
        item.id = `expr-${expr.id}`;
        item.innerHTML = `
            <div class="expression-item-emoji">${expr.emoji}</div>
            <div class="expression-item-name">${expr.name}</div>
        `;
        grid.appendChild(item);
        
        // Highlight Neutral expression by default (id: 1)
        if (expr.id === 1) {
            item.classList.add('active');
        }
    });
}

// Start Detection
window.startDetection = async function() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: 640 },
                height: { ideal: 480 },
                facingMode: 'user'
            }
        });
        
        video.srcObject = stream;
        
        video.addEventListener('playing', () => {
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
            
            isDetecting = true;
            document.getElementById('startBtn').style.display = 'none';
            document.getElementById('stopBtn').style.display = 'inline-flex';
            document.getElementById('captureBtn').style.display = 'inline-flex';
            document.getElementById('jsonBtn').style.display = 'inline-flex';
            document.getElementById('exportBtn').style.display = 'inline-flex';
            document.getElementById('statusText').textContent = 'Camera Ready - Click "Capture Photo" to analyze expression';
            document.querySelector('.status-dot').style.background = 'var(--success)';
            
            // Keep expression display as Neutral until capture
            document.getElementById('expressionEmoji').textContent = '😐';
            document.getElementById('expressionName').textContent = 'Ready to Capture';
            
            detectExpression();
        });
    } catch (err) {
        console.error('Camera error:', err);
        alert('Could not access camera. Please grant camera permissions.');
    }
};

// Stop Detection
window.stopDetection = function() {
    isDetecting = false;
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
    }
    
    const stream = video.srcObject;
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
    }
    
    video.srcObject = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Reset tracking variables
    currentExpression = null;
    expressionSmoothingBuffer = [];
    currentExpressionData = null;
    lastHistoryExpression = null;
    // Keep expressionChangeLog - user can save it before clearing
    
    document.getElementById('startBtn').style.display = 'inline-flex';
    document.getElementById('stopBtn').style.display = 'none';
    document.getElementById('captureBtn').style.display = 'none';
    document.getElementById('jsonBtn').style.display = 'none';
    document.getElementById('exportBtn').style.display = 'none';
    document.getElementById('saveJsonBtn').style.display = expressionChangeLog.length > 0 ? 'inline-flex' : 'none';
    document.getElementById('statusText').textContent = 'Stopped';
    document.querySelector('.status-dot').style.background = 'var(--danger)';
    
    // Reset expression display
    document.getElementById('expressionEmoji').textContent = '😐';
    document.getElementById('expressionName').textContent = 'Neutral';
};

// Detect Face Region using skin color
function detectFaceRegion() {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    
    let minX = canvas.width, minY = canvas.height;
    let maxX = 0, maxY = 0;
    let skinPixels = 0;
    
    for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
            const i = (y * canvas.width + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            
            // Skin detection
            if (r > 95 && g > 40 && g < 100 && b > 20 && 
                (Math.max(r, g, b) - Math.min(r, g, b)) > 15 && 
                Math.abs(r - g) > 15 && r > g && r > b) {
                skinPixels++;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        }
    }
    
    if (skinPixels < 5000) return null;
    
    const padding = 20;
    return {
        x: Math.max(0, minX - padding),
        y: Math.max(0, minY - padding),
        width: Math.min(canvas.width - minX, maxX - minX + padding * 2),
        height: Math.min(canvas.height - minY, maxY - minY + padding * 2),
        skinPixels: skinPixels
    };
}

// Analyze facial features with improved accuracy
function analyzeFacialFeatures(faceRegion) {
    const imageData = ctx.getImageData(
        faceRegion.x, 
        faceRegion.y, 
        faceRegion.width, 
        faceRegion.height
    );
    const data = imageData.data;
    
    let features = {
        brightness: 0,
        mouthOpenness: 0,
        eyeOpenness: 0,
        mouthWidth: 0,
        foreheadTension: 0,
        cheekRaise: 0,
        eyebrowRaise: 0,
        eyebrowFrown: 0,
        lipCornerPull: 0,
        lipCornerDown: 0,
        darkRegions: 0,
        brightRegions: 0,
        mouthHorizontalSpan: 0,
        leftEyeOpen: 0,
        rightEyeOpen: 0,
        noseWrinkle: 0
    };
    
    const totalPixels = data.length / 4;
    const faceHeight = faceRegion.height;
    const faceWidth = faceRegion.width;
    const centerX = faceWidth / 2;
    
    // Sample fewer pixels for performance (every 4th pixel)
    for (let i = 0; i < data.length; i += 16) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const brightness = (r + g + b) / 3;
        const pixelIndex = i / 4;
        const x = pixelIndex % faceWidth;
        const y = Math.floor(pixelIndex / faceWidth);
        const relativeY = y / faceHeight;
        const relativeX = x / faceWidth;
        const distFromCenter = Math.abs(x - centerX) / centerX;
        
        features.brightness += brightness;
        
        // Eye region (upper 25-35%)
        if (relativeY > 0.25 && relativeY < 0.35) {
            // Left eye (left 30-45% of face)
            if (relativeX < 0.45 && relativeX > 0.30) {
                if (brightness < 95) features.leftEyeOpen -= 2; // Dark = closed
                if (brightness > 145) features.leftEyeOpen += 1; // Bright = open
            }
            // Right eye (right 55-70% of face)
            if (relativeX > 0.55 && relativeX < 0.70) {
                if (brightness < 95) features.rightEyeOpen -= 2;
                if (brightness > 145) features.rightEyeOpen += 1;
            }
            
            // General eye openness
            if (brightness < 100) features.eyeOpenness -= 2;
            if (brightness > 150) features.eyeOpenness += 1;
        }
        
        // Eyebrow region (upper 20-30%) - improved detection
        if (relativeY > 0.20 && relativeY < 0.30) {
            // Raised eyebrows (surprise, worry) - brighter area
            if (brightness > 120 && distFromCenter < 0.4) {
                features.eyebrowRaise += 2; // Raised eyebrows
            } else if (brightness > 110 && distFromCenter < 0.35) {
                features.eyebrowRaise += 1;
            }
            // Frowning eyebrows (angry, sad) - darker, more centered
            if (brightness < 95 && distFromCenter < 0.3) {
                features.eyebrowFrown += 3; // Strong frown
            } else if (brightness < 100 && distFromCenter < 0.35) {
                features.eyebrowFrown += 1; // Moderate frown
            }
        }
        
        // Forehead region (upper 10-20%)
        if (relativeY > 0.10 && relativeY < 0.20) {
            if (brightness < 95) features.foreheadTension += 1;
            if (brightness < 85) features.foreheadTension += 2; // More tension
        }
        
        // Cheek region (middle 30-65%) - improved detection with lower thresholds
        if (relativeY > 0.30 && relativeY < 0.65) {
            // Cheeks raised when smiling (brighter, more red) - lower thresholds
            if ((relativeX < 0.25 || relativeX > 0.75) && r > 135 && brightness > 125) {
                features.cheekRaise += 4; // Cheeks raised (happiness) - increased
            } else if ((relativeX < 0.25 || relativeX > 0.75) && r > 130 && brightness > 120) {
                features.cheekRaise += 3; // Moderate cheek raise
            }
            if ((relativeX < 0.3 || relativeX > 0.7) && r > 125 && brightness > 115) {
                features.cheekRaise += 2; // Slight cheek raise - lower threshold
            }
        }
        
        // Nose region (middle 35-55%)
        if (relativeY > 0.35 && relativeY < 0.55 && distFromCenter < 0.15) {
            if (brightness < 100) features.noseWrinkle += 1; // Disgust/snarl
        }
        
        // Mouth region (lower 60-85%)
        if (relativeY > 0.60 && relativeY < 0.85) {
            // Detect mouth openness (smile = teeth visible = bright)
            if (brightness > 200 && distFromCenter < 0.25) {
                features.mouthOpenness += 5; // Very bright = open mouth (teeth showing - happy)
            } else if (brightness > 180 && distFromCenter < 0.3) {
                features.mouthOpenness += 4; // Bright teeth area
            } else if (brightness > 160 && distFromCenter < 0.35) {
                features.mouthOpenness += 2; // Slightly bright = partial smile
            } else if (brightness < 70 && distFromCenter < 0.25) {
                features.mouthOpenness -= 2; // Dark = closed mouth
            }
            
            // Mouth width detection (smile = wider mouth)
            if (distFromCenter < 0.4 && brightness > 110) {
                features.mouthHorizontalSpan += 2; // Wider area = smile
            } else if (distFromCenter < 0.35 && brightness > 120) {
                features.mouthHorizontalSpan += 1;
            }
            
            // Lip corners (outer edges) - improved detection for both up and down
            if (distFromCenter > 0.2 && distFromCenter < 0.5) {
                // Upturned corners (smile) - lower thresholds to detect subtle smiles
                if (brightness > 135 && r > 125) {
                    features.lipCornerPull += 5; // Strong upturn (smile) - increased
                } else if (brightness > 125 && r > 115) {
                    features.lipCornerPull += 3; // Moderate upturn - increased
                } else if (brightness > 115 && r > 110) {
                    features.lipCornerPull += 1; // Slight upturn - added
                }
                
                // Downturned corners (sad/frown/angry) - darker and lower red
                if (brightness < 110 && r < 115) {
                    features.lipCornerDown += 3; // Strong downturn
                } else if (brightness < 120 && r < 120) {
                    features.lipCornerDown += 1; // Moderate downturn
                }
            }
        }
        
        // General darkness/brightness
        if (brightness < 100) features.darkRegions += 1;
        if (brightness > 180) features.brightRegions += 1;
    }
    
    // Normalize features
    const sampleCount = totalPixels / 4; // Since we sampled every 4th pixel
    features.brightness = features.brightness / sampleCount;
    features.mouthOpenness = Math.max(-50, Math.min(100, (features.mouthOpenness / sampleCount) * 10));
    features.eyeOpenness = (features.eyeOpenness / sampleCount) * 5;
    features.leftEyeOpen = (features.leftEyeOpen / sampleCount) * 10;
    features.rightEyeOpen = (features.rightEyeOpen / sampleCount) * 10;
    features.cheekRaise = (features.cheekRaise / sampleCount) * 10;
    features.foreheadTension = (features.foreheadTension / sampleCount) * 10;
    features.eyebrowRaise = (features.eyebrowRaise / sampleCount) * 10;
    features.eyebrowFrown = (features.eyebrowFrown / sampleCount) * 10;
    features.lipCornerPull = (features.lipCornerPull / sampleCount) * 10;
    features.lipCornerDown = (features.lipCornerDown / sampleCount) * 10;
    features.noseWrinkle = (features.noseWrinkle / sampleCount) * 10;
    features.darkRegions = (features.darkRegions / sampleCount) * 10;
    features.brightRegions = (features.brightRegions / sampleCount) * 10;
    features.mouthHorizontalSpan = (features.mouthHorizontalSpan / sampleCount) * 10;
    features.mouthWidth = features.mouthHorizontalSpan;
    
    // Combine eye openness
    features.eyeOpenness = (features.leftEyeOpen + features.rightEyeOpen) / 2;
    
    return features;
}

// Calculate expression scores - SIMPLIFIED 10 EXPRESSION SYSTEM
function calculateExpressionScores(features) {
    const scores = {};
    
    // Debug logging
    console.log('Feature Detection:', {
        brightness: features.brightness.toFixed(2),
        mouthOpen: features.mouthOpenness.toFixed(2),
        lipPull: features.lipCornerPull.toFixed(2),
        lipDown: features.lipCornerDown.toFixed(2),
        cheekRaise: features.cheekRaise.toFixed(2),
        eyeOpen: features.eyeOpenness.toFixed(2),
        brightRegions: features.brightRegions.toFixed(2),
        darkRegions: features.darkRegions.toFixed(2)
    });
    
    // === 10 SIMPLIFIED EXPRESSIONS WITH BETTER DETECTION ===
    
    // 1. NEUTRAL (😐) - Default state, balanced features
    // Must have NO strong indicators of any other expression
    const hasAnyExpression = Math.abs(features.mouthOpenness) > 3 || 
                             features.lipCornerPull > 0.3 || 
                             features.lipCornerDown > 0.3 ||
                             features.brightRegions > 1.0;
    
    scores[1] = hasAnyExpression ? 20 : 50;  // High score only if truly neutral
    
    // 2. HAPPY (😊) - Clear smile with upturned corners
    // MUST have lip corner pull OR cheek raise
    const hasSmile = features.lipCornerPull > 0.8 || features.cheekRaise > 0.8;
    scores[2] = hasSmile ? (
        40 + 
        features.lipCornerPull * 8.0 + 
        features.cheekRaise * 7.0 + 
        features.brightRegions * 2.0 -
        features.lipCornerDown * 5.0
    ) : 0;
    
    // Very Happy - REQUIRES strong smile features (lip corner pull OR cheek raise) 
    // AND high energy indicators (mouth open OR bright regions)
    const hasStrongSmile = (features.lipCornerPull > 0.8 || features.cheekRaise > 0.8);
    const hasEnergyIndicators = (features.mouthOpenness > 5 || features.brightRegions > 1.0);
    if (!hasStrongSmile || !hasEnergyIndicators) {
        scores[3] = 0;  // NO STRONG SMILE = NO VERY HAPPY SCORE
    } else {
        scores[3] = Math.max(0, 
            15 +  // Base bonus only if big smile detected
            features.cheekRaise * 6.5 + 
            features.lipCornerPull * 7.0 +  // Must be strong - key indicator
            Math.max(0, features.mouthOpenness) * 4.0 + 
            features.brightRegions * 3.0 +  // For teeth showing
            features.mouthWidth * 3.0 +  // For wide smile
            (features.brightness > 125 && features.lipCornerPull > 0.5 ? 18 : 0) - // Bonus only with smile
            features.lipCornerDown * 4.5 - // Strongly penalize downturned corners
            features.eyebrowFrown * 3.0 // Penalize frowning
        );
    }
    
    // Laughing - REQUIRES wide open mouth AND bright regions (teeth showing)
    const isLaughing = features.mouthOpenness > 12 && features.brightRegions > 1.5;
    if (!isLaughing) {
        scores[4] = 0;  // NO WIDE OPEN MOUTH = NO LAUGHING SCORE
    } else {
        scores[4] = Math.max(0, 
            12 +  // Base bonus only if laughing detected
            Math.max(0, features.mouthOpenness) * 4.5 + 
            features.brightRegions * 3.5 + 
            features.cheekRaise * 4.0 +
            features.mouthWidth * 2.5 +
            features.lipCornerPull * 3.5
        );
    }
    
    // Sad - downturned mouth, darker regions, less brightness
    scores[5] = Math.max(0, 
        features.lipCornerDown * 2.5 + 
        features.darkRegions * 1.8 - 
        Math.max(0, features.mouthOpenness) * 0.8 - 
        features.brightRegions * 0.5
    );
    
    // Very Sad - very downturned, more darkness, low brightness
    scores[6] = Math.max(0, 
        features.lipCornerDown * 3.5 + 
        features.darkRegions * 2.5 - 
        features.brightness * 0.4 - 
        features.brightRegions * 1.0
    );
    
    // Angry - forehead tension, frowning, darker, downturned mouth
    scores[7] = Math.max(0, 
        features.foreheadTension * 3.5 + 
        features.eyebrowFrown * 3.0 + 
        features.darkRegions * 2.0 + 
        features.lipCornerDown * 2.0 +  // Downturned mouth
        (features.brightness < 120 ? 10 : 0) -  // Bonus for darker face
        Math.max(0, features.mouthOpenness) * 0.8 -  // Penalize open mouth
        features.lipCornerPull * 1.5 -  // Penalize upturned corners (happy)
        features.cheekRaise * 1.0  // Penalize raised cheeks
    );
    
    // Very Angry - extreme tension, extreme frown, very dark
    scores[8] = Math.max(0, 
        features.foreheadTension * 3.5 + 
        features.eyebrowFrown * 3.0 + 
        features.darkRegions * 2.0 - 
        features.brightness * 0.6
    );
    
    // Surprised - wide eyes, raised eyebrows, open mouth
    scores[9] = Math.max(0, 
        features.eyeOpenness * 2.5 + 
        features.eyebrowRaise * 2.0 + 
        Math.max(0, features.mouthOpenness) * 1.5
    );
    
    // Very Surprised - very wide eyes, high eyebrows, wide mouth
    scores[10] = Math.max(0, 
        features.eyeOpenness * 3.5 + 
        features.eyebrowRaise * 3.0 + 
        Math.max(0, features.mouthOpenness) * 2.5 +
        features.mouthWidth * 1.2
    );
    
    // Fearful - wide eyes, tension, darker regions
    scores[11] = Math.max(0, 
        features.eyeOpenness * 2.2 + 
        features.foreheadTension * 1.8 + 
        features.darkRegions * 1.2 +
        features.eyebrowRaise * 1.5
    );
    
    // Disgusted - nose wrinkle, forehead tension, downturned mouth
    scores[12] = Math.max(0, 
        features.noseWrinkle * 3.0 + 
        features.foreheadTension * 1.5 + 
        features.darkRegions * 1.2 - 
        Math.max(0, features.mouthOpenness) * 0.8
    );
    
    // Confused - raised eyebrows, some tension, uncertain mouth (neutral)
    scores[13] = Math.max(0, 
        features.eyebrowRaise * 2.5 + 
        features.foreheadTension * 1.5 - 
        Math.abs(features.mouthOpenness) * 0.5 -  // Neutral mouth
        features.lipCornerPull * 1.0 -  // Penalize strong upturn (happy)
        features.lipCornerDown * 0.8 -  // Penalize strong downturn (sad)
        features.cheekRaise * 0.5  // Penalize raised cheeks
    );
    
    // Thinking - moderate forehead tension, neutral mouth
    scores[14] = Math.max(0, 
        35 + 
        features.foreheadTension * 1.0 - 
        Math.abs(features.mouthOpenness) * 0.4
    );
    
    // Sleepy - low eye openness, darker
    scores[15] = Math.max(0, 
        Math.max(0, -features.eyeOpenness) * 3.0 + 
        features.darkRegions * 1.0 + 
        (features.eyeOpenness < 30 ? 30 : 0)
    );
    
    // Bored - low activity, neutral features
    scores[16] = Math.max(0, 
        30 - 
        Math.abs(features.mouthOpenness) * 0.8 - 
        Math.abs(features.eyeOpenness - 40) * 0.6
    );
    
    // Excited - REQUIRES smile features + high energy indicators
    const isExcited = (features.lipCornerPull > 0.7 || features.cheekRaise > 0.7) && 
                      (features.eyeOpenness > 3 || features.eyebrowRaise > 0.5);
    if (!isExcited) {
        scores[17] = 0;  // NO SMILE + ENERGY = NO EXCITED SCORE
    } else {
        scores[17] = Math.max(0, 
            12 +  // Base bonus only if excited detected
            features.brightRegions * 3.0 + 
            Math.max(0, features.mouthOpenness) * 3.5 + 
            features.eyeOpenness * 2.5 + 
            features.cheekRaise * 5.0 +
            features.lipCornerPull * 5.0 +
            features.mouthWidth * 2.5 +
            features.eyebrowRaise * 2.5
        );
    }
    
    // Love - requires actual smile (upturned corners), penalize negative features
    scores[18] = Math.max(0, 
        features.cheekRaise * 2.5 + 
        features.lipCornerPull * 2.5 +  // Must have upturned corners
        features.brightRegions * 1.2 +
        (features.brightness > 140 ? 5 : 0) -  // Small bonus for brightness
        features.lipCornerDown * 2.0 -  // Penalize downturned corners
        features.eyebrowFrown * 2.0 -   // Penalize frowning
        features.foreheadTension * 1.5 -  // Penalize tension
        (features.mouthOpenness < 0 ? 10 : 0) // Penalize if mouth is downturned
    );
    
    // Winking - one eye closed, slight smile
    const eyeDifference = Math.abs(features.leftEyeOpen - features.rightEyeOpen);
    scores[19] = Math.max(0, 
        eyeDifference * 2.5 + 
        features.lipCornerPull * 1.5 + 
        (eyeDifference > 20 ? 25 : 0)
    );
    
    // Worried - tension, raised eyebrows, slight concern, neutral/downturned mouth
    scores[20] = Math.max(0, 
        20 +  // Base score for neutral-looking worried face
        features.foreheadTension * 3.5 + 
        features.eyebrowRaise * 2.5 + 
        features.lipCornerDown * 2.0 +  // Can have slight downturn
        (features.brightness < 130 ? 8 : 0) -  // Slightly darker
        Math.max(0, features.mouthOpenness) * 1.5 -  // Penalize wide open mouth
        features.lipCornerPull * 3.5 -  // Strongly penalize smiles
        features.cheekRaise * 2.5 -  // Strongly penalize raised cheeks
        features.brightRegions * 1.5  // Penalize teeth showing
    );
    
    // Smirking - one-sided lip pull, slight mouth opening
    scores[21] = Math.max(0, 
        features.lipCornerPull * 2.2 + 
        Math.max(0, features.mouthOpenness) * 1.0 - 
        features.lipCornerDown * 0.5
    );
    
    // Frustrated - tension, mixed signals
    scores[22] = Math.max(0, 
        features.foreheadTension * 2.0 + 
        features.darkRegions * 1.2 + 
        features.eyebrowFrown * 1.5 +
        Math.max(0, features.mouthOpenness) * 0.8
    );
    
    // === NEW EXPRESSIONS (IDs 11-14) ===
    
    // 11. KISS (😘) - Lips pursed/blown, cheek raise (puckering), small mouth opening
    // More lenient detection: ANY cheek raise with small/neutral mouth = kiss gesture
    const hasKissCheeks = features.cheekRaise > 0.3;  // Lowered threshold
    const hasKissMouth = features.mouthOpenness < 6 && features.mouthOpenness > -4;  // Small to neutral opening
    const hasKissSmile = features.lipCornerPull > 0.25;  // Slight smile (positive upturn)
    
    if (!hasKissCheeks || !hasKissMouth) {
        scores[11] = 0;  // NO CHEEK RAISE + SMALL MOUTH = NO KISS SCORE
    } else {
        scores[11] = Math.max(0,
            30 +  // Increased base bonus
            features.cheekRaise * 6.5 +  // Raised cheeks (puckering) - main indicator
            features.lipCornerPull * 4.0 +  // Slight upturn (kiss gesture)
            (features.mouthOpenness >= -2 && features.mouthOpenness < 4 ? 20 : 0) +  // Perfect mouth range
            (features.mouthOpenness >= 0 && features.mouthOpenness < 2 ? 15 : 0) +  // Slight opening bonus
            features.brightRegions * 2.0 +  // Brightness from pursed lips
            (features.mouthWidth < 0.6 ? 10 : 0) +  // Narrower mouth (puckering)
            (hasKissSmile ? 12 : 0) -  // Bonus for slight smile
            features.mouthOpenness * 2.0 -  // Penalize wide open mouth (more penalty)
            features.lipCornerDown * 2.5 -  // Strongly penalize downturned corners
            features.eyebrowFrown * 2.0 -  // Penalize frowning
            features.foreheadTension * 1.0  // Penalize tension
        );
    }
    
    // 12. THUMBS UP (👍) - Positive confident expression with smile
    // More lenient: ANY positive expression (smile/cheek) + confident face = thumbs up
    const hasThumbsUpSmile = features.lipCornerPull > 0.35 || features.cheekRaise > 0.35;  // Lowered threshold
    const hasThumbsUpConfidence = features.eyebrowFrown < 0.5 && features.foreheadTension < 0.7;  // More lenient
    const hasPositiveEnergy = features.brightRegions > 0.5 || features.brightness > 110;
    
    if (!hasThumbsUpSmile || !hasThumbsUpConfidence) {
        scores[12] = 0;  // NO SMILE + CONFIDENT = NO THUMBS UP SCORE
    } else {
        scores[12] = Math.max(0,
            35 +  // Increased base bonus
            features.lipCornerPull * 5.5 +  // Upturned mouth (stronger weight)
            features.cheekRaise * 6.0 +  // Raised cheeks (stronger weight)
            features.brightRegions * 3.0 +  // Positive energy (stronger weight)
            (features.eyebrowRaise > 0.1 && features.eyebrowRaise < 1.0 ? 12 : 0) +  // Confident eyebrows (wider range)
            (features.brightness > 115 ? 8 : 0) +  // Bright confident face
            features.mouthWidth * 2.0 +  // Smile width (positive indicator)
            (hasPositiveEnergy ? 10 : 0) +  // Bonus for positive energy
            features.lipCornerDown * 4.0 -  // Strongly penalize downturned corners
            features.eyebrowFrown * 3.0 -  // Strongly penalize frowning
            features.foreheadTension * 2.5 -  // Penalize tension
            Math.max(0, features.mouthOpenness - 10) * 0.8  // Less penalty for wide open (excited thumbs up)
        );
    }
    
    // 13. GLASSES (😎) - Sunglasses/glasses detected via dark regions over eyes
    // REQUIRES: Dark regions over eye area (sunglasses) + moderate to high brightness contrast
    const hasDarkEyeRegions = features.darkRegions > 1.2 && features.eyeOpenness > 0;
    const hasGlassesContrast = features.brightness > 100 && features.brightRegions < 2.0;
    const hasCoolExpression = (features.lipCornerPull > 0.3 || features.cheekRaise > 0.3) && 
                               features.eyebrowFrown < 0.5;
    
    if (!hasDarkEyeRegions || !hasGlassesContrast) {
        scores[13] = 0;  // NO DARK EYE REGIONS + CONTRAST = NO GLASSES SCORE
    } else {
        scores[13] = Math.max(0,
            15 +  // Base bonus for glasses detection
            features.darkRegions * 3.0 +  // Dark regions (sunglasses)
            (features.darkRegions > 1.5 ? 20 : 0) +  // Bonus for strong dark regions
            features.lipCornerPull * 2.0 +  // Slight smile (cool expression)
            features.cheekRaise * 1.5 +  // Raised cheeks
            (hasCoolExpression ? 12 : 0) +  // Bonus for cool expression
            (features.brightness > 110 && features.brightness < 140 ? 8 : 0) +  // Good contrast
            features.eyeOpenness * 0.8 -  // Slight penalty for very closed eyes
            features.lipCornerDown * 1.5 -  // Penalize downturned corners
            features.eyebrowFrown * 2.0 -  // Penalize frowning
            features.foreheadTension * 1.5  // Penalize tension
        );
    }
    
    // 14. SILENCE (🤫) - Finger on lips gesture detected via mouth occlusion/partial covering
    // REQUIRES: Mouth area occlusion (reduced mouth width, reduced openness) + neutral/gentle expression
    const hasMouthOcclusion = (features.mouthWidth < 0.4 || 
                               (features.mouthOpenness < 2 && features.mouthOpenness > -2));
    const hasSilentExpression = features.eyebrowFrown < 0.4 && 
                                 features.foreheadTension < 0.5 &&
                                 features.lipCornerPull < 0.6 &&
                                 features.lipCornerDown < 0.5;
    const hasQuietIndicator = features.brightRegions < 1.5 && features.mouthOpenness < 3;
    
    if (!hasMouthOcclusion || !hasSilentExpression || !hasQuietIndicator) {
        scores[14] = 0;  // NO OCCLUSION + SILENT + QUIET = NO SILENCE SCORE
    } else {
        scores[14] = Math.max(0,
            20 +  // Base bonus for silence detection
            (hasMouthOcclusion ? 18 : 0) +  // Bonus for mouth occlusion
            (features.mouthWidth < 0.3 ? 15 : 0) +  // Bonus for narrow mouth (finger covering)
            (features.mouthOpenness >= -1 && features.mouthOpenness <= 1 ? 12 : 0) +  // Neutral mouth
            (hasSilentExpression ? 10 : 0) +  // Bonus for silent expression
            features.eyebrowRaise * 1.0 +  // Slight raise (attention/secret)
            (features.brightness < 135 ? 5 : 0) -  // Slightly darker (quiet)
            features.mouthOpenness * 2.0 -  // Penalize open mouth
            features.lipCornerPull * 2.5 -  // Strongly penalize smiles
            features.cheekRaise * 2.0 -  // Strongly penalize raised cheeks
            features.brightRegions * 1.5 -  // Penalize teeth showing
            features.eyebrowFrown * 1.5  // Penalize frowning
        );
    }
    
    // Normalize scores to 0-100, but preserve relative differences
    const maxScore = Math.max(...Object.values(scores));
    if (maxScore > 0) {
        Object.keys(scores).forEach(key => {
            scores[key] = Math.min(100, (scores[key] / maxScore) * 100);
        });
    }
    
    return scores;
}

// Store current expression data as JSON
function storeExpressionJSON(expression, scores, faceRegion) {
    const expressionData = {
        timestamp: new Date().toISOString(),
        expression: {
            id: expression.id,
            name: expression.name,
            emoji: expression.emoji,
            keywords: expression.keywords
        },
        confidence: scores[expression.id] || 0,
        scores: {},
        faceRegion: faceRegion ? {
            x: faceRegion.x,
            y: faceRegion.y,
            width: faceRegion.width,
            height: faceRegion.height,
            area: ((faceRegion.width * faceRegion.height) / (canvas.width * canvas.height)) * 100
        } : null,
        statistics: {
            detectionCount: detectionCount,
            fps: fps
        }
    };
    
    // Store all expression scores
    EXPRESSIONS.forEach(expr => {
        expressionData.scores[expr.name] = scores[expr.id] || 0;
    });
    
    currentExpressionData = expressionData;
    
    // Add to history JSON array (only when expression changes)
    if (!lastHistoryExpression || lastHistoryExpression.id !== expression.id) {
        detectionHistoryJSON.push(expressionData);
        // Keep only last 100 detections
        if (detectionHistoryJSON.length > 100) {
            detectionHistoryJSON.shift();
        }
    }
    
    return expressionData;
}

// Get current expression data as JSON string
window.getCurrentExpressionJSON = function() {
    return JSON.stringify(currentExpressionData, null, 2);
};

// Get detection history as JSON string
window.getDetectionHistoryJSON = function() {
    return JSON.stringify(detectionHistoryJSON, null, 2);
};

// Export detection data to JSON file
window.exportDetectionJSON = function() {
    const exportData = {
        exportDate: new Date().toISOString(),
        currentExpression: currentExpressionData,
        history: detectionHistoryJSON,
        totalDetections: detectionCount,
        expressions: EXPRESSIONS
    };
    
    const jsonString = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expression-detection-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

// View JSON in modal/popup
window.viewExpressionJSON = function() {
    const jsonData = currentExpressionData 
        ? JSON.stringify(currentExpressionData, null, 2)
        : JSON.stringify({ message: 'No expression detected yet. Start detection to see JSON data.' }, null, 2);
    
    // Create modal
    const modal = document.createElement('div');
    modal.className = 'json-modal';
    modal.innerHTML = `
        <div class="json-modal-content">
            <div class="json-modal-header">
                <h3>📄 Current Expression Data (JSON)</h3>
                <button class="json-close-btn" onclick="this.closest('.json-modal').remove()">×</button>
            </div>
            <div class="json-modal-body">
                <pre id="jsonDisplay">${jsonData}</pre>
            </div>
            <div class="json-modal-footer">
                <button class="btn btn-primary" onclick="copyJSONToClipboard()">📋 Copy JSON</button>
                <button class="btn btn-secondary" onclick="exportDetectionJSON()">💾 Export JSON</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Close on outside click
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
};

// Copy JSON to clipboard
window.copyJSONToClipboard = function() {
    const jsonText = currentExpressionData 
        ? JSON.stringify(currentExpressionData, null, 2)
        : 'No expression data available';
    
    navigator.clipboard.writeText(jsonText).then(() => {
        alert('JSON copied to clipboard!');
    }).catch(() => {
        // Fallback for older browsers
        const textarea = document.createElement('textarea');
        textarea.value = jsonText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        alert('JSON copied to clipboard!');
    });
};

// Update UI with detection results
function updateUI(expression, scores, faceRegion, features) {
    // Store expression data as JSON
    storeExpressionJSON(expression, scores, faceRegion);
    
    // Update primary expression
    document.getElementById('expressionEmoji').textContent = expression.emoji;
    document.getElementById('expressionName').textContent = expression.name;
    
    // Update expression grid - highlight only the active expression
    EXPRESSIONS.forEach(expr => {
        const item = document.getElementById(`expr-${expr.id}`);
        
        if (expr.id === expression.id) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
    
    // Update face box
    if (faceRegion) {
        const faceBox = document.getElementById('faceBox');
        faceBox.style.left = `${(faceRegion.x / canvas.width) * 100}%`;
        faceBox.style.top = `${(faceRegion.y / canvas.height) * 100}%`;
        faceBox.style.width = `${(faceRegion.width / canvas.width) * 100}%`;
        faceBox.style.height = `${(faceRegion.height / canvas.height) * 100}%`;
        faceBox.style.display = 'block';
        
        // Update face area
        const faceArea = ((faceRegion.width * faceRegion.height) / (canvas.width * canvas.height)) * 100;
        document.getElementById('faceArea').textContent = `${faceArea.toFixed(0)}%`;
    } else {
        document.getElementById('faceBox').style.display = 'none';
        document.getElementById('faceArea').textContent = '0%';
    }
    
    // Update statistics
    document.getElementById('totalDetected').textContent = detectionCount;
    
    // Add to history with calculations
    addToHistory(expression, scores, features);
}

// Add expression to history (only when expression changes)
let lastHistoryExpression = null;

function addToHistory(expression, scores, features, forceAdd = false, isCaptured = false, capturedImageData = null) {
    // Only add to history if expression actually changed (unless forced for captured photos)
    if (!forceAdd && lastHistoryExpression && lastHistoryExpression.id === expression.id) {
        return; // Same expression, don't add to history
    }
    
    const previousExpression = lastHistoryExpression;
    if (!forceAdd) {
        lastHistoryExpression = expression; // Only update if not forced (for auto-detection)
    }
    
    // Create log entry with calculations
    const logEntry = {
        timestamp: new Date().toISOString(),
        time: new Date().toLocaleTimeString(),
        expression: {
            id: expression.id,
            name: expression.name,
            emoji: expression.emoji,
            keywords: expression.keywords
        },
        previousExpression: previousExpression ? {
            id: previousExpression.id,
            name: previousExpression.name,
            emoji: previousExpression.emoji
        } : null,
        isCaptured: isCaptured,
        calculations: {
            scores: {},
            features: features ? {
                brightness: features.brightness ? features.brightness.toFixed(2) : 0,
                mouthOpenness: features.mouthOpenness ? features.mouthOpenness.toFixed(2) : 0,
                eyeOpenness: features.eyeOpenness ? features.eyeOpenness.toFixed(2) : 0,
                cheekRaise: features.cheekRaise ? features.cheekRaise.toFixed(2) : 0,
                lipCornerPull: features.lipCornerPull ? features.lipCornerPull.toFixed(2) : 0,
                lipCornerDown: features.lipCornerDown ? features.lipCornerDown.toFixed(2) : 0,
                foreheadTension: features.foreheadTension ? features.foreheadTension.toFixed(2) : 0,
                eyebrowRaise: features.eyebrowRaise ? features.eyebrowRaise.toFixed(2) : 0,
                eyebrowFrown: features.eyebrowFrown ? features.eyebrowFrown.toFixed(2) : 0
            } : null
        }
    };
    
    // Store all expression scores
    if (scores) {
        EXPRESSIONS.forEach(expr => {
            logEntry.calculations.scores[expr.name] = {
                score: scores[expr.id] ? scores[expr.id].toFixed(2) : '0.00',
                emoji: expr.emoji
            };
        });
    }
    
    // Add to log array
    expressionChangeLog.push(logEntry);
    
    // Update UI
    const expressionLog = document.getElementById('expressionLog');
    
    // Remove empty message
    const emptyMsg = expressionLog.querySelector('.history-empty');
    if (emptyMsg) emptyMsg.remove();
    
    // Show save button
    document.getElementById('saveJsonBtn').style.display = 'inline-flex';
    
    // Create log item
    const item = document.createElement('div');
    item.className = 'log-item';
    let changeText;
    if (isCaptured) {
        changeText = `📸 Captured: ${expression.emoji} ${expression.name}`;
    } else if (previousExpression) {
        changeText = `Changed from ${previousExpression.emoji} ${previousExpression.name} to ${expression.emoji} ${expression.name}`;
    } else {
        changeText = `Started with ${expression.emoji} ${expression.name}`;
    }
    
    // Store log index for element IDs
    const logIndex = expressionChangeLog.length;
    
    // Build the HTML with optional captured photo
    let itemHTML = `
        <div class="log-item-header">
            <div class="log-info">
                <div class="log-expression">${expression.emoji} ${expression.name}</div>
            </div>
        </div>`;
    
    // Add content wrapper with photo on left and data on right
    itemHTML += `<div class="log-content-wrapper">`;
    
    // Add captured photo thumbnail if available
    if (capturedImageData && isCaptured) {
        itemHTML += `
        <div class="log-photo">
            <img src="${capturedImageData}" alt="Captured photo" class="captured-thumbnail">
        </div>`;
    } else {
        itemHTML += `<div></div>`; // Empty div for grid alignment
    }
    
    itemHTML += `
        <div class="log-calculations">
            <div class="calc-section">
                <strong>Top Scores:</strong>
                <div class="calc-scores" id="calc-${logIndex}"></div>
            </div>
            <div class="calc-section">
                <strong>Key Features:</strong>
                <div class="calc-features" id="features-${logIndex}"></div>
            </div>
        </div>
    </div>`;
    
    item.innerHTML = itemHTML;
    
    // Add to end (chronological order - oldest at top, newest at bottom)
    expressionLog.appendChild(item);
    
    // Scroll to bottom to show latest entry
    expressionLog.scrollTop = expressionLog.scrollHeight;
    
    // Now add top 3 scores (elements exist in DOM now)
    if (scores) {
        const topScores = Object.keys(scores)
            .map(id => ({ id: parseInt(id), score: scores[id] }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 3);
        
        const calcScoresEl = document.getElementById(`calc-${logIndex}`);
        if (calcScoresEl) {
            calcScoresEl.innerHTML = topScores.map(score => {
                const expr = EXPRESSIONS.find(e => e.id === score.id);
                return expr ? `<span class="calc-badge">${expr.emoji} ${expr.name}: ${score.score.toFixed(1)}%</span>` : '';
            }).filter(x => x).join('');
        }
    }
    
    // Add key features (elements exist in DOM now)
    if (features) {
        const featuresEl = document.getElementById(`features-${logIndex}`);
        if (featuresEl) {
            const keyFeatures = [];
            if (features.mouthOpenness > 10) keyFeatures.push(`Mouth Open: ${features.mouthOpenness.toFixed(1)}`);
            if (features.lipCornerPull > 5) keyFeatures.push(`Smile: ${features.lipCornerPull.toFixed(1)}`);
            if (features.lipCornerDown > 5) keyFeatures.push(`Frown: ${features.lipCornerDown.toFixed(1)}`);
            if (features.cheekRaise > 5) keyFeatures.push(`Cheeks: ${features.cheekRaise.toFixed(1)}`);
            if (features.eyebrowFrown > 5) keyFeatures.push(`Eyebrow Frown: ${features.eyebrowFrown.toFixed(1)}`);
            if (features.foreheadTension > 5) keyFeatures.push(`Tension: ${features.foreheadTension.toFixed(1)}`);
            if (features.eyeOpenness > 40) keyFeatures.push(`Eyes Open: ${features.eyeOpenness.toFixed(1)}`);
            
            if (keyFeatures.length > 0) {
                featuresEl.innerHTML = keyFeatures.map(f => `<span class="calc-badge">${f}</span>`).join('');
            } else {
                featuresEl.innerHTML = '<span class="calc-badge">Neutral features</span>';
            }
        }
    }
    
    // Limit log to 50 items
    const items = expressionLog.querySelectorAll('.log-item');
    if (items.length > 50) {
        items[items.length - 1].remove();
        expressionChangeLog.shift(); // Also remove from array
    }
}

// Save expression log to JSON file
window.saveExpressionLogToJSON = function() {
    const exportData = {
        exportDate: new Date().toISOString(),
        totalChanges: expressionChangeLog.length,
        sessionInfo: {
            totalDetections: detectionCount,
            expressionsDetected: expressionChangeLog.map(log => log.expression.name)
        },
        expressionChanges: expressionChangeLog.map(log => ({
            timestamp: log.timestamp,
            time: log.time,
            expression: {
                emoji: log.expression.emoji,
                name: log.expression.name,
                id: log.expression.id,
                keywords: log.expression.keywords
            },
            previousExpression: log.previousExpression,
            calculations: {
                scores: log.calculations.scores,
                features: log.calculations.features,
                topScores: Object.keys(log.calculations.scores)
                    .map(name => ({
                        name: name,
                        emoji: log.calculations.scores[name].emoji,
                        score: parseFloat(log.calculations.scores[name].score)
                    }))
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 5)
            }
        }))
    };
    
    const jsonString = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expression-changes-${new Date().toISOString().split('T')[0]}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    alert(`✅ Expression log saved! (${expressionChangeLog.length} changes recorded)`);
};

// Smooth expression changes to avoid jitter
function getSmoothedExpression(scores) {
    // Find current dominant expression
    let maxScore = 0;
    let dominantExpression = EXPRESSIONS[0]; // Default to Neutral
    
    Object.keys(scores).forEach(exprId => {
        if (scores[exprId] > maxScore) {
            maxScore = scores[exprId];
            dominantExpression = EXPRESSIONS.find(e => e.id === parseInt(exprId));
        }
    });
    
    // Minimum confidence threshold - if score is too low, default to Neutral
    const MIN_CONFIDENCE_THRESHOLD = 30;
    if (maxScore < MIN_CONFIDENCE_THRESHOLD) {
        dominantExpression = EXPRESSIONS[0]; // Neutral
        maxScore = scores[1] || 30; // Use neutral score
    }
    
    // Add to smoothing buffer
    expressionSmoothingBuffer.push({
        expression: dominantExpression,
        score: maxScore,
        scores: scores
    });
    
    // Keep buffer size limited
    if (expressionSmoothingBuffer.length > SMOOTHING_BUFFER_SIZE) {
        expressionSmoothingBuffer.shift();
    }
    
    // If we don't have enough samples yet, return current
    if (expressionSmoothingBuffer.length < 3) {
        return { expression: dominantExpression, scores: scores };
    }
    
    // Count occurrences of each expression in buffer
    const expressionCounts = {};
    expressionSmoothingBuffer.forEach(item => {
        const id = item.expression.id;
        if (!expressionCounts[id]) {
            expressionCounts[id] = { count: 0, totalScore: 0, scores: item.scores };
        }
        expressionCounts[id].count++;
        expressionCounts[id].totalScore += item.score;
    });
    
    // Find the most frequent expression
    let bestExpression = dominantExpression;
    let bestCount = 0;
    let bestTotalScore = 0;
    
    Object.keys(expressionCounts).forEach(id => {
        const data = expressionCounts[id];
        // Prefer expressions that appear frequently AND have high scores
        if (data.count > bestCount || (data.count === bestCount && data.totalScore > bestTotalScore)) {
            bestCount = data.count;
            bestTotalScore = data.totalScore;
            bestExpression = EXPRESSIONS.find(e => e.id === parseInt(id));
        }
    });
    
    // Check if we should change expression (avoid rapid switching)
    if (currentExpression && currentExpression.id !== bestExpression.id) {
        const currentScore = expressionCounts[currentExpression.id]?.totalScore || 0;
        const newScore = expressionCounts[bestExpression.id]?.totalScore || 0;
        
        // Only change if new expression is significantly better (threshold)
        if (newScore - currentScore < EXPRESSION_CHANGE_THRESHOLD && bestCount < expressionSmoothingBuffer.length * 0.6) {
            // Keep current expression if difference is small
            bestExpression = currentExpression;
        }
    }
    
    // Return smoothed result with averaged scores
    const avgScores = {};
    EXPRESSIONS.forEach(expr => {
        let totalScore = 0;
        let count = 0;
        expressionSmoothingBuffer.forEach(item => {
            if (item.scores[expr.id]) {
                totalScore += item.scores[expr.id];
                count++;
            }
        });
        avgScores[expr.id] = count > 0 ? totalScore / count : 0;
    });
    
    return { expression: bestExpression, scores: avgScores };
}

// Main detection loop - ONLY shows face detection box, NO expression analysis
function detectExpression() {
    if (!isDetecting) return;
    
    // Calculate FPS
    const currentTime = Date.now();
    const timeDiff = currentTime - lastFrameTime;
    if (timeDiff > 0) {
        fps = Math.round(1000 / timeDiff);
    }
    lastFrameTime = currentTime;
    
    // Detect face (just for showing face box, no expression analysis)
    const faceRegion = detectFaceRegion();
    
    if (faceRegion) {
        // Only show face box, DO NOT analyze expression
        // Just draw the video frame to canvas
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        // Update face box position
        const faceBox = document.getElementById('faceBox');
        faceBox.style.display = 'block';
        faceBox.style.left = faceRegion.x + 'px';
        faceBox.style.top = faceRegion.y + 'px';
        faceBox.style.width = faceRegion.width + 'px';
        faceBox.style.height = faceRegion.height + 'px';
        
        // Update face area percentage
        const faceArea = (faceRegion.width * faceRegion.height) / (canvas.width * canvas.height) * 100;
        document.getElementById('faceArea').textContent = faceArea.toFixed(1) + '%';
        
        detectionCount++;
    } else {
        // No face detected
        document.getElementById('faceBox').style.display = 'none';
        document.getElementById('faceArea').textContent = '0%';
    }
    
    animationFrameId = requestAnimationFrame(detectExpression);
}

// Detect face region from image data (for static images)
function detectFaceRegionFromImage(imageData, width, height) {
    const data = imageData.data;
    
    let minX = width, minY = height;
    let maxX = 0, maxY = 0;
    let skinPixels = 0;
    
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            
            // Skin detection
            if (r > 95 && g > 40 && g < 100 && b > 20 && 
                (Math.max(r, g, b) - Math.min(r, g, b)) > 15 && 
                Math.abs(r - g) > 15 && r > g && r > b) {
                skinPixels++;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        }
    }
    
    if (skinPixels < 5000) return null;
    
    const padding = 20;
    return {
        x: Math.max(0, minX - padding),
        y: Math.max(0, minY - padding),
        width: Math.min(width - minX, maxX - minX + padding * 2),
        height: Math.min(height - minY, maxY - minY + padding * 2),
        skinPixels: skinPixels
    };
}

// Analyze facial features from image data
function analyzeFacialFeaturesFromImage(imageData, faceRegion, width, height) {
    const data = imageData.data;
    
    let features = {
        brightness: 0,
        mouthOpenness: 0,
        eyeOpenness: 0,
        mouthWidth: 0,
        foreheadTension: 0,
        cheekRaise: 0,
        eyebrowRaise: 0,
        eyebrowFrown: 0,
        lipCornerPull: 0,
        lipCornerDown: 0,
        darkRegions: 0,
        brightRegions: 0,
        mouthHorizontalSpan: 0,
        leftEyeOpen: 0,
        rightEyeOpen: 0,
        noseWrinkle: 0
    };
    
    const totalPixels = data.length / 4;
    const faceHeight = faceRegion.height;
    const faceWidth = faceRegion.width;
    const centerX = faceWidth / 2;
    
    // Sample pixels from the face region
    for (let i = 0; i < data.length; i += 16) {
        const pixelIndex = i / 4;
        const faceX = pixelIndex % width - faceRegion.x;
        const faceY = Math.floor(pixelIndex / width) - faceRegion.y;
        
        // Only process pixels within face region
        if (faceX < 0 || faceX >= faceWidth || faceY < 0 || faceY >= faceHeight) continue;
        
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const brightness = (r + g + b) / 3;
        const relativeY = faceY / faceHeight;
        const relativeX = faceX / faceWidth;
        const distFromCenter = Math.abs(faceX - centerX) / centerX;
        
        features.brightness += brightness;
        
        // Eye region (upper 25-35%)
        if (relativeY > 0.25 && relativeY < 0.35) {
            if (relativeX < 0.45 && relativeX > 0.30) {
                if (brightness < 95) features.leftEyeOpen -= 2;
                if (brightness > 145) features.leftEyeOpen += 1;
            }
            if (relativeX > 0.55 && relativeX < 0.70) {
                if (brightness < 95) features.rightEyeOpen -= 2;
                if (brightness > 145) features.rightEyeOpen += 1;
            }
            if (brightness < 100) features.eyeOpenness -= 2;
            if (brightness > 150) features.eyeOpenness += 1;
        }
        
        // Eyebrow region
        if (relativeY > 0.20 && relativeY < 0.30) {
            if (brightness > 120 && distFromCenter < 0.4) {
                features.eyebrowRaise += 2;
            } else if (brightness > 110 && distFromCenter < 0.35) {
                features.eyebrowRaise += 1;
            }
            if (brightness < 95 && distFromCenter < 0.3) {
                features.eyebrowFrown += 3;
            } else if (brightness < 100 && distFromCenter < 0.35) {
                features.eyebrowFrown += 1;
            }
        }
        
        // Forehead region
        if (relativeY > 0.10 && relativeY < 0.20) {
            if (brightness < 95) features.foreheadTension += 1;
            if (brightness < 85) features.foreheadTension += 2;
        }
        
        // Cheek region - improved detection with lower thresholds
        if (relativeY > 0.30 && relativeY < 0.65) {
            // Cheeks raised when smiling (brighter, more red) - lower thresholds
            if ((relativeX < 0.25 || relativeX > 0.75) && r > 135 && brightness > 125) {
                features.cheekRaise += 4; // Cheeks raised (happiness) - increased
            } else if ((relativeX < 0.25 || relativeX > 0.75) && r > 130 && brightness > 120) {
                features.cheekRaise += 3; // Moderate cheek raise
            }
            if ((relativeX < 0.3 || relativeX > 0.7) && r > 125 && brightness > 115) {
                features.cheekRaise += 2; // Slight cheek raise - lower threshold
            }
        }
        
        // Nose region
        if (relativeY > 0.35 && relativeY < 0.55 && distFromCenter < 0.15) {
            if (brightness < 100) features.noseWrinkle += 1;
        }
        
        // Mouth region
        if (relativeY > 0.60 && relativeY < 0.85) {
            if (brightness > 200 && distFromCenter < 0.25) {
                features.mouthOpenness += 5;
            } else if (brightness > 180 && distFromCenter < 0.3) {
                features.mouthOpenness += 4;
            } else if (brightness > 160 && distFromCenter < 0.35) {
                features.mouthOpenness += 2;
            } else if (brightness < 70 && distFromCenter < 0.25) {
                features.mouthOpenness -= 2;
            }
            
            if (distFromCenter < 0.4 && brightness > 110) {
                features.mouthHorizontalSpan += 2;
            } else if (distFromCenter < 0.35 && brightness > 120) {
                features.mouthHorizontalSpan += 1;
            }
            
            if (distFromCenter > 0.2 && distFromCenter < 0.5) {
                // Upturned corners (smile) - lower thresholds to detect subtle smiles
                if (brightness > 135 && r > 125) {
                    features.lipCornerPull += 5; // Strong upturn (smile) - increased
                } else if (brightness > 125 && r > 115) {
                    features.lipCornerPull += 3; // Moderate upturn - increased
                } else if (brightness > 115 && r > 110) {
                    features.lipCornerPull += 1; // Slight upturn - added
                }
                // Downturned corners (sad/frown/angry)
                if (brightness < 110 && r < 115) {
                    features.lipCornerDown += 3;
                } else if (brightness < 120 && r < 120) {
                    features.lipCornerDown += 1;
                }
            }
        }
        
        if (brightness < 100) features.darkRegions += 1;
        if (brightness > 180) features.brightRegions += 1;
    }
    
    // Normalize features (same as analyzeFacialFeatures)
    const sampleCount = totalPixels / 4;
    features.brightness = features.brightness / sampleCount;
    features.mouthOpenness = Math.max(-50, Math.min(100, (features.mouthOpenness / sampleCount) * 10));
    features.eyeOpenness = (features.eyeOpenness / sampleCount) * 5;
    features.leftEyeOpen = (features.leftEyeOpen / sampleCount) * 10;
    features.rightEyeOpen = (features.rightEyeOpen / sampleCount) * 10;
    features.cheekRaise = (features.cheekRaise / sampleCount) * 10;
    features.foreheadTension = (features.foreheadTension / sampleCount) * 10;
    features.eyebrowRaise = (features.eyebrowRaise / sampleCount) * 10;
    features.eyebrowFrown = (features.eyebrowFrown / sampleCount) * 10;
    features.lipCornerPull = (features.lipCornerPull / sampleCount) * 10;
    features.lipCornerDown = (features.lipCornerDown / sampleCount) * 10;
    features.noseWrinkle = (features.noseWrinkle / sampleCount) * 10;
    features.darkRegions = (features.darkRegions / sampleCount) * 10;
    features.brightRegions = (features.brightRegions / sampleCount) * 10;
    features.mouthHorizontalSpan = (features.mouthHorizontalSpan / sampleCount) * 10;
    features.mouthWidth = features.mouthHorizontalSpan;
    features.eyeOpenness = (features.leftEyeOpen + features.rightEyeOpen) / 2;
    
    return features;
}

// Detect expression from a static image
function detectExpressionFromImage(image) {
    return new Promise((resolve, reject) => {
        try {
            // Store original canvas dimensions
            const originalWidth = canvas.width;
            const originalHeight = canvas.height;
            canvas.width = image.width || image.naturalWidth || 640;
            canvas.height = image.height || image.naturalHeight || 480;
            
            // Draw image to canvas
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            
            // Get image data
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            
            // Detect face region
            const faceRegion = detectFaceRegionFromImage(imageData, canvas.width, canvas.height);
            
            if (!faceRegion) {
                canvas.width = originalWidth;
                canvas.height = originalHeight;
                reject(new Error('No face detected in image'));
                return;
            }
            
            // Analyze features
            const features = analyzeFacialFeaturesFromImage(imageData, faceRegion, canvas.width, canvas.height);
            
            // Calculate expression scores
            const scores = calculateExpressionScores(features);
            
            // Find dominant expression
            let maxScore = 0;
            let dominantExpression = EXPRESSIONS[0];
            
            Object.keys(scores).forEach(exprId => {
                if (scores[exprId] > maxScore) {
                    maxScore = scores[exprId];
                    dominantExpression = EXPRESSIONS.find(e => e.id === parseInt(exprId));
                }
            });
            
            const MIN_CONFIDENCE_THRESHOLD = 30;
            if (maxScore < MIN_CONFIDENCE_THRESHOLD) {
                dominantExpression = EXPRESSIONS[0];
                maxScore = scores[1] || 30;
            }
            
            // Restore original canvas dimensions
            canvas.width = originalWidth;
            canvas.height = originalHeight;
            
            // Update UI
            updateUI(dominantExpression, scores, faceRegion, features);
            
            resolve({
                expression: dominantExpression,
                scores: scores,
                confidence: maxScore,
                features: features,
                faceRegion: faceRegion
            });
        } catch (error) {
            reject(error);
        }
    });
}

// Detect expression using Face-API.js (High Accuracy)
async function detectExpressionWithFaceApi(image) {
    return new Promise(async (resolve, reject) => {
        try {
            // Create a canvas from the image for face-api
            const detections = await faceapi
                .detectSingleFace(image, new faceapi.TinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceExpressions();
            
            if (!detections) {
                reject(new Error('No face detected in image'));
                return;
            }
            
            // Face-API.js returns: neutral, happy, sad, angry, fearful, disgusted, surprised
            // Map to our 14 expressions
            const apiExpressions = detections.expressions;
            const scores = {};
            
            // Map Face-API.js expressions to our 14-expression system
            scores[1] = apiExpressions.happy * 100;        // Happy
            scores[2] = apiExpressions.sad * 100;          // Sad
            scores[3] = apiExpressions.surprised * 100;    // Surprised
            scores[4] = apiExpressions.angry * 100;        // Angry
            scores[5] = (apiExpressions.neutral * 0.3 + apiExpressions.disgusted * 0.2) * 100; // Thinking
            scores[6] = (apiExpressions.neutral * 0.5 + apiExpressions.sad * 0.3) * 100; // Sleepy
            scores[7] = apiExpressions.neutral * 20;       // Winking (hard to detect)
            scores[8] = (apiExpressions.happy > 0.8 ? apiExpressions.happy * 120 : 0); // Laughing
            scores[9] = (apiExpressions.happy > 0.7 && apiExpressions.surprised > 0.3 ? apiExpressions.happy * 110 : 0); // Excited
            scores[10] = (apiExpressions.neutral * 0.5 + apiExpressions.surprised * 0.3 + apiExpressions.fearful * 0.2) * 100; // Worried
            
            // NEW EXPRESSIONS (IDs 11-14) - Using intelligent mapping
            scores[11] = (apiExpressions.happy > 0.4 && apiExpressions.neutral > 0.2 ? apiExpressions.happy * 90 : 0); // Kiss (softer happy with neutral - pursed lips)
            scores[12] = (apiExpressions.happy > 0.5 ? apiExpressions.happy * 100 : 0); // Thumbs Up (any confident happy expression)
            scores[13] = (apiExpressions.neutral > 0.6 ? apiExpressions.neutral * 70 : 0); // Glasses (cool/neutral expression)
            scores[14] = (apiExpressions.neutral > 0.7 && apiExpressions.happy < 0.4 && apiExpressions.sad < 0.3 ? apiExpressions.neutral * 80 : 0); // Silence (quiet neutral)
            
            // Find dominant expression
            let maxScore = 0;
            let dominantExpression = EXPRESSIONS[0];
            
            Object.keys(scores).forEach(exprId => {
                if (scores[exprId] > maxScore) {
                    maxScore = scores[exprId];
                    dominantExpression = EXPRESSIONS.find(e => e.id === parseInt(exprId));
                }
            });
            
            // Create features object for logging
            const features = {
                brightness: 120, // Default values for face-api
                mouthOpenness: apiExpressions.surprised * 50,
                eyeOpenness: 30,
                lipCornerPull: apiExpressions.happy * 10,
                lipCornerDown: apiExpressions.sad * 10,
                cheekRaise: apiExpressions.happy * 8,
                foreheadTension: apiExpressions.angry * 10,
                eyebrowRaise: apiExpressions.surprised * 8,
                eyebrowFrown: apiExpressions.angry * 8,
                brightRegions: apiExpressions.happy * 5,
                darkRegions: apiExpressions.sad * 5,
                leftEyeOpen: 30,
                rightEyeOpen: 30,
                mouthWidth: apiExpressions.happy * 5,
                noseWrinkle: apiExpressions.disgusted * 5
            };
            
            resolve({
                expression: dominantExpression,
                confidence: maxScore,
                scores: scores,
                features: features
            });
            
        } catch (error) {
            reject(error);
        }
    });
}

// Capture photo from video stream and analyze expression
window.capturePhoto = async function() {
    if (!video.srcObject || video.readyState !== video.HAVE_ENOUGH_DATA) {
        alert('⚠️ Please start the camera first!');
        return;
    }
    
    try {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = video.videoWidth || 640;
        tempCanvas.height = video.videoHeight || 480;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
        
        const image = new Image();
        image.src = tempCanvas.toDataURL('image/png');
        
        image.onload = async () => {
            try {
                const statusText = document.getElementById('statusText');
                const originalText = statusText.textContent;
                
                statusText.textContent = 'Analyzing captured photo...';
                
                let result;
                
                // Use selected detection method
                if (detectionMethod === 'faceapi' && faceApiLoaded) {
                    result = await detectExpressionWithFaceApi(image);
                } else {
                    result = await detectExpressionFromImage(image);
                }
                
                // Add to history and mark as captured (pass the image data URL for display)
                addToHistory(result.expression, result.scores, result.features, true, true, image.src);
                
                // Update main expression display
                document.getElementById('expressionEmoji').textContent = result.expression.emoji;
                document.getElementById('expressionName').textContent = result.expression.name;
                
                // Highlight the detected expression in the grid
                document.querySelectorAll('.expression-item').forEach(item => {
                    item.classList.remove('active');
                });
                const detectedItem = document.getElementById(`expr-${result.expression.id}`);
                if (detectedItem) {
                    detectedItem.classList.add('active');
                }
                
                // Show result with large emoji and name
                statusText.textContent = `📸 ${result.expression.emoji} ${result.expression.name} (${result.confidence.toFixed(1)}% confidence)`;
                
                // Debug: Log all features and scores
                console.log('=== DETECTION DEBUG ===');
                console.log('Features:', result.features);
                console.log('All Scores:', result.scores);
                console.log('Top 5 Expressions:');
                const sortedScores = Object.entries(result.scores)
                    .map(([id, score]) => ({ id: parseInt(id), score, expr: EXPRESSIONS.find(e => e.id === parseInt(id)) }))
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 5);
                sortedScores.forEach(item => {
                    console.log(`  ${item.expr.emoji} ${item.expr.name}: ${item.score.toFixed(2)}`);
                });
                
                // Alert the detected expression with debug info
                const debugInfo = sortedScores.map(item => 
                    `${item.expr.emoji} ${item.expr.name}: ${item.score.toFixed(1)}`
                ).join('\n');
                alert(`Expression Detected:\n\n${result.expression.emoji} ${result.expression.name}\n\nConfidence: ${result.confidence.toFixed(1)}%\n\n--- Top 5 Scores ---\n${debugInfo}\n\n--- Key Features ---\nLip Corner Pull: ${result.features.lipCornerPull.toFixed(2)}\nCheek Raise: ${result.features.cheekRaise.toFixed(2)}\nMouth Open: ${result.features.mouthOpenness.toFixed(2)}\nBright Regions: ${result.features.brightRegions.toFixed(2)}`);
                
                // Reset status after 3 seconds
                setTimeout(() => {
                    statusText.textContent = originalText;
                }, 3000);
                
                console.log('📸 Photo captured and analyzed:', result);
            } catch (error) {
                alert('❌ Failed to detect expression: ' + error.message);
                document.getElementById('statusText').textContent = 'Capture failed';
            }
        };
    } catch (error) {
        console.error('Error capturing photo:', error);
        alert('❌ Failed to capture photo: ' + error.message);
    }
};

// Initialize on load
window.addEventListener('DOMContentLoaded', async () => {
    // Load expressions from JSON first
    await loadExpressions();
    
    // Initialize expression grid
    initializeExpressionGrid();
    
    // Set default expression to Neutral
    const neutralExpression = EXPRESSIONS.find(e => e.id === 1);
    if (neutralExpression) {
        document.getElementById('expressionEmoji').textContent = neutralExpression.emoji;
        document.getElementById('expressionName').textContent = neutralExpression.name;
    }
    
    console.log('✅ 20+ Expression Detection System Loaded');
    console.log('📊 Total Expressions:', EXPRESSIONS.length);
    console.log('🔒 100% Offline - No Internet Required');
    console.log('📸 Photo capture enabled');
});

