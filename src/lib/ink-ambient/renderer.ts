import {
  FLOCK_BLINK_FREQUENCY,
  FLOCK_HUNT_BRIGHT_RED_COLOR,
  OBJECT_TIP_OFFSET_FRACTION,
  PREDATOR_SPAWN_TINT_COLOR,
  PREY_SPAWN_TINT_COLOR,
  SPAWN_RIPPLE_ALPHA,
  SPAWN_RIPPLE_END_RADIUS_FRACTION,
  SPAWN_RIPPLE_LINE_WIDTH,
  SPAWN_RIPPLE_START_RADIUS_FRACTION,
  SPAWN_TINT_DURATION_SECONDS,
  TRAIL_ALPHA_STEP,
} from "./config";
import { clamp, isPenLike, tipPosition, trailMaxAge } from "./physics";
import { renderedOpacityMultiplier } from "./lifecycle";
import { DEFAULT_SIM_CONFIG, trailScale, type SimConfig } from "./sim-config";
import type { InkEffect, InkObject, Rect } from "./types";

const SPRITE_SIZE = 96;

// Precomputed from each source SVG's actual path content bounding box (not the
// declared viewBox/width/height — the pen source's declared canvas has a large
// unused margin). Both shapes are normalized to the same TARGET_SPAN so they
// render at the same base size; the predator/prey size difference comes
// entirely from InkObject.radius (role-based), not these assets' unrelated
// native scales. TARGET_SPAN is derived from OBJECT_TIP_OFFSET_FRACTION so the
// trail's tip-offset calculation (physics.ts) and this sprite geometry never
// drift apart.
const TARGET_SPAN = OBJECT_TIP_OFFSET_FRACTION * SPRITE_SIZE;

// Both source SVGs are authored with their tip pointing up (toward -y); the
// object's local "forward" axis is +x (see applyHeadingRotation's use of
// atan2(vy, vx)). A +90 degree pre-rotation converts "tip up" to "tip +x" so
// the nib leads in the direction of travel once the per-object heading
// rotation is applied on top.
const SHAPE_TIP_ROTATION = Math.PI / 2;

const PENCIL_PATH_D =
  "M1747.67 3412.84L4.48922 3416.91L0.000213253 1494.65L0.000163439 588.669C-0.0822588 547.621 31.0241 508.182 59.9775 479.093L830.74 9.0521C836.533 3.27086 844.4 0.0326536 852.609 0.000154095C860.799 -0.0256456 868.694 3.18917 874.52 8.94991L1670.64 479.095C1699.75 508.068 1743.07 543.543 1743.18 584.597L1743.18 1490.58L1747.67 3412.84Z M4.48926 3574.41L1753.74 3574.41L1753.74 4173.91C1753.74 4245.04 1725.3 4313.29 1674.72 4363.6C1624.14 4413.91 1555.56 4442.16 1484.01 4442.2C1483.98 4442.16 274.25 4442.16 274.25 4442.16C202.687 4442.19 134.089 4413.91 83.5094 4363.6C32.93 4313.29 4.48927 4245.04 4.48928 4173.91L4.48926 3574.41Z";
const PENCIL_CENTER = { x: 876.8288706, y: 2221.0871772 };
const PENCIL_SCALE = TARGET_SPAN / 4442.2256456;

const PEN_PATH_D =
  "M2429.7 468.828H2428.85V1711.51C2474.08 1727.07 2507.29 1778.31 2507.29 1839.12C2507.29 1912.34 2459.29 1971.62 2400 1971.67C2340.71 1971.62 2292.71 1912.34 2292.71 1839.12C2292.71 1778.31 2325.92 1727.07 2371.15 1711.51V468.828H2370.3C2255.34 976.551 2055.82 1441.92 1805.65 1881.94C1882.7 2052.51 1930.04 2265.05 1944.33 2524.26H2855.67C2869.96 2265.05 2917.3 2052.51 2994.35 1881.94C2744.18 1441.92 2544.66 976.551 2429.7 468.828Z M2822.95 2831.17H1977.05V2613.36H2822.95V2831.17Z";
const PEN_CENTER = { x: 2400, y: 1649.999 };
const PEN_SCALE = TARGET_SPAN / 2362.342;

// Burst/catch effect: fills with this ink-blot silhouette (growing then
// fading) instead of a stroked ring. Centered/sized from its own bbox the
// same way as the pen/pencil shapes above.
const INK_BLOT_PATH_D =
  "M 1444.320312 2.210938 C 1425.679688 9.199219 1410.730469 26.5 1395.261719 59.441406 C 1369.058594 115.019531 1347.601562 207.589844 1333.710938 325.179688 C 1331.78125 341.929688 1330.191406 356.648438 1330.191406 358.121094 C 1330.191406 359.589844 1338.640625 349.839844 1349.011719 336.21875 C 1421.460938 240.890625 1474.558594 151.820312 1493.03125 94.410156 C 1501.121094 69.378906 1503.230469 41.960938 1498.308594 28.710938 C 1490.039062 7.179688 1464.539062 -5.339844 1444.320312 2.210938 Z M 1444.320312 2.210938  M 755.707031 142.25 C 743.574219 145.75 726.867188 154.589844 719.308594 161.761719 C 711.21875 168.941406 704.183594 184.210938 702.953125 196.910156 C 701.019531 216.96875 712.976562 251.199219 734.605469 287.820312 C 746.210938 307.511719 772.585938 346.890625 808.988281 398.96875 C 881.789062 502.949219 908.164062 557.421875 908.164062 603.980469 C 908.164062 628.820312 899.722656 648.699219 881.789062 666.550781 C 861.214844 686.789062 844.859375 690.839844 824.636719 680.539062 C 811.449219 673.730469 787.183594 647.230469 760.101562 609.679688 C 729.855469 567.730469 716.84375 552.089844 703.832031 541.410156 C 679.917969 521.71875 658.640625 521.171875 638.417969 539.199219 C 629.449219 547.300781 621.535156 561.839844 621.535156 570.308594 C 621.535156 587.050781 633.140625 606.738281 663.738281 640.96875 C 697.5 678.691406 709.460938 698.570312 709.460938 716.609375 C 709.460938 729.308594 705.765625 737.949219 695.039062 749.730469 C 683.609375 762.429688 674.992188 765.929688 658.113281 764.820312 C 640.703125 763.710938 624.175781 755.25 582.851562 726.539062 C 546.800781 701.699219 539.066406 697.101562 524.996094 692.679688 C 505.652344 686.609375 494.398438 689.558594 480.683594 704.269531 C 458.878906 727.648438 458.351562 751.941406 479.277344 776.960938 C 489.125 788.738281 503.71875 800.339844 541.527344 826.839844 C 593.226562 863.269531 608.171875 876.890625 617.140625 896.949219 C 622.941406 909.648438 623.117188 926.03125 617.84375 937.621094 C 608.523438 957.679688 577.046875 964.488281 526.226562 957.5 C 496.511719 953.449219 462.394531 945.898438 378.34375 924.558594 C 307.652344 906.519531 278.285156 899.710938 245.226562 893.820312 C 238.015625 892.351562 219.378906 891.25 203.902344 891.25 C 178.933594 891.25 174.710938 891.800781 166.097656 895.300781 C 140.597656 906.148438 132.863281 930.261719 149.742188 946.640625 C 170.84375 967.25 220.257812 977.191406 366.558594 990.621094 C 447.273438 997.980469 462.394531 999.460938 498.796875 1004.609375 C 564.035156 1013.621094 599.027344 1025.398438 613.273438 1042.890625 C 619.074219 1050.058594 619.425781 1057.429688 614.855469 1074.539062 C 603.953125 1115.390625 572.300781 1137.480469 515.324219 1144.101562 C 479.628906 1148.339844 435.316406 1145.570312 348.976562 1133.980469 C 244.523438 1119.988281 242.765625 1119.808594 200.386719 1119.621094 C 167.503906 1119.441406 157.65625 1120.179688 147.632812 1122.75 C 108.769531 1132.871094 90.484375 1154.960938 90.484375 1191.949219 C 90.484375 1212.558594 94 1223.421875 103.671875 1233.71875 C 129.519531 1260.773438 179.109375 1256.542969 319.960938 1215.5 C 417.203125 1187.160156 460.988281 1177.039062 500.730469 1173.910156 C 579.15625 1167.839844 616.085938 1195.441406 616.789062 1261.144531 C 617.316406 1307.332031 595.6875 1327.023438 507.238281 1361.4375 C 463.980469 1378.183594 441.117188 1390.332031 429.160156 1402.660156 C 412.632812 1419.40625 409.816406 1440.019531 421.074219 1463.757812 C 427.226562 1477.007812 433.03125 1481.609375 443.054688 1481.609375 C 457.472656 1481.609375 468.902344 1472.773438 516.734375 1425.480469 C 558.757812 1383.707031 578.101562 1371.375 598.851562 1372.847656 C 611.335938 1373.769531 621.535156 1381.128906 636.835938 1400.082031 C 670.246094 1441.675781 667.609375 1472.40625 628.21875 1500.746094 C 613.800781 1511.238281 586.894531 1525.589844 552.078125 1541.785156 C 482.441406 1573.988281 463.097656 1589.265625 460.285156 1613.554688 C 458.878906 1625.886719 465.386719 1639.6875 479.277344 1655.144531 C 504.773438 1682.933594 532.03125 1687.167969 560.519531 1668.210938 C 580.035156 1654.960938 597.269531 1634.167969 637.011719 1575.644531 C 673.585938 1521.359375 684.3125 1509.027344 701.371094 1501.113281 C 713.152344 1495.777344 720.363281 1497.617188 731.441406 1509.394531 C 754.652344 1533.871094 766.609375 1579.328125 759.925781 1616.5 C 752.71875 1656.25 731.089844 1693.238281 687.65625 1740.167969 C 659.519531 1770.347656 640.175781 1788.382812 574.9375 1844.695312 C 521.304688 1890.886719 484.550781 1926.585938 470.132812 1946.644531 C 465.210938 1953.269531 458.527344 1964.863281 454.835938 1972.410156 C 449.207031 1984.738281 448.503906 1987.683594 448.328125 2000.933594 C 448.328125 2019.890625 452.726562 2029.828125 468.550781 2046.019531 C 489.476562 2067.550781 517.789062 2081.539062 541.527344 2081.722656 C 554.011719 2081.90625 557 2081.171875 567.375 2075.832031 C 585.3125 2066.632812 600.433594 2047.859375 616.085938 2015.105469 C 625.757812 1994.859375 633.492188 1973.515625 647.738281 1927.324219 C 679.390625 1825.554688 687.480469 1800.527344 696.621094 1777.339844 C 720.890625 1714.402344 748.320312 1675.757812 780.5 1659.5625 C 812.855469 1643.183594 846.089844 1645.394531 890.230469 1667.109375 C 918.539062 1680.910156 927.332031 1692.871094 928.738281 1720.109375 C 929.792969 1740.351562 926.101562 1759.304688 911.683594 1805.863281 C 890.582031 1874.140625 888.820312 1897.878906 903.945312 1915.363281 C 912.738281 1925.484375 925.398438 1930.820312 941.574219 1930.820312 C 952.828125 1931.003906 955.996094 1930.269531 962.851562 1926.035156 C 981.84375 1914.257812 990.460938 1893.644531 1004 1827.027344 C 1016.660156 1765.746094 1023.519531 1746.609375 1038.820312 1731.886719 C 1050.78125 1720.476562 1064.320312 1717.714844 1081.71875 1723.050781 C 1103.878906 1729.863281 1114.789062 1753.601562 1116.890625 1798.6875 C 1118.480469 1834.757812 1114.789062 1872.300781 1097.199219 1992.46875 C 1083.308594 2087.609375 1079.609375 2138.035156 1083.839844 2173.734375 C 1089.808594 2223.054688 1108.628906 2247.164062 1142.921875 2249.738281 C 1174.570312 2252.132812 1203.941406 2237.960938 1216.421875 2213.855469 C 1224.511719 2198.210938 1227.148438 2184.042969 1227.148438 2156.4375 C 1226.96875 2115.765625 1219.589844 2078.410156 1191.980469 1978.851562 C 1184.589844 1952.535156 1175.101562 1917.753906 1170.878906 1901.558594 C 1136.941406 1771.820312 1145.730469 1716.058594 1201.828125 1705.386719 C 1211.679688 1703.546875 1214.839844 1703.730469 1223.28125 1706.304688 C 1248.949219 1714.035156 1262.320312 1733.910156 1290.449219 1806.601562 C 1314.890625 1869.355469 1329.839844 1887.757812 1356.390625 1887.757812 C 1363.960938 1887.757812 1369.929688 1886.46875 1377.140625 1882.972656 C 1400.710938 1872.113281 1408.441406 1854.449219 1401.410156 1826.660156 C 1398.601562 1815.066406 1392.621094 1801.632812 1369.410156 1755.257812 C 1350.769531 1718.082031 1344.261719 1699.496094 1344.261719 1684.039062 C 1344.441406 1664.53125 1352.878906 1652.019531 1373.980469 1640.609375 C 1402.289062 1624.964844 1425.5 1628.460938 1450.300781 1652.203125 C 1471.929688 1672.996094 1488.460938 1701.890625 1528.191406 1789.300781 C 1566.179688 1873.035156 1579.71875 1897.144531 1601.171875 1919.226562 C 1626.5 1945.359375 1653.929688 1948.300781 1684.699219 1928.058594 C 1730.421875 1897.695312 1728.480469 1856.472656 1678.71875 1803.472656 C 1660.429688 1783.964844 1639.679688 1765.378906 1593.96875 1727.652344 C 1542.089844 1684.773438 1519.230469 1664.347656 1499.710938 1643.921875 C 1452.230469 1593.679688 1443.789062 1554.484375 1474.039062 1524.855469 C 1497.25 1502.21875 1534.351562 1502.21875 1570.75 1524.855469 C 1598.890625 1542.335938 1616.300781 1558.164062 1682.941406 1626.621094 C 1746.949219 1692.136719 1771.921875 1712.011719 1802.339844 1721.210938 C 1814.46875 1724.894531 1835.398438 1724.15625 1845.601562 1719.554688 C 1858.261719 1713.851562 1862.308594 1691.398438 1854.039062 1672.445312 C 1842.261719 1645.761719 1813.070312 1622.019531 1725.851562 1568.46875 C 1646.191406 1519.703125 1607.679688 1489.519531 1592.378906 1464.675781 C 1577.078125 1439.648438 1579.191406 1418.671875 1599.769531 1395.300781 C 1606.269531 1387.753906 1609.609375 1381.679688 1612.78125 1371.925781 C 1621.039062 1346.53125 1637.570312 1325 1654.628906 1317.269531 C 1679.601562 1306.046875 1715.820312 1310.460938 1760.839844 1330.335938 C 1784.050781 1340.644531 1814.46875 1357.390625 1873.558594 1392.90625 C 1953.21875 1440.570312 1983.988281 1454.738281 2011.949219 1456.582031 C 2031.820312 1458.050781 2040.960938 1455.109375 2051.339844 1444.25 C 2066.460938 1428.425781 2071.03125 1404.683594 2061.710938 1390.882812 C 2059.429688 1387.570312 2052.921875 1381.679688 2047.121094 1377.816406 C 2024.078125 1362.175781 1991.730469 1352.605469 1890.261719 1330.890625 C 1752.570312 1301.628906 1706.859375 1286.539062 1680.480469 1261.328125 C 1662.539062 1244.03125 1659.730469 1228.019531 1670.808594 1204.828125 C 1679.601562 1186.609375 1695.949219 1169.5 1713.539062 1160.480469 C 1746.601562 1143.550781 1780.359375 1141.339844 1860.371094 1151.648438 C 1911.539062 1158.089844 1933.171875 1159.558594 1949.351562 1157.539062 C 1985.21875 1152.929688 2001.570312 1138.578125 2008.960938 1105.820312 C 2011.949219 1092.761719 2010.191406 1059.449219 2005.441406 1034.789062 C 1997.179688 991.730469 1982.058594 977 1948.289062 979.210938 C 1923.851562 980.679688 1901.339844 990.070312 1826.429688 1029.820312 C 1732.53125 1079.320312 1711.070312 1087.789062 1677.488281 1087.96875 C 1662.019531 1087.96875 1658.679688 1087.421875 1649.878906 1083.191406 C 1644.429688 1080.609375 1636.691406 1074.910156 1632.820312 1070.488281 C 1623.328125 1060.371094 1613.660156 1039.210938 1610.320312 1021.171875 C 1607.859375 1008.109375 1607.859375 1006.078125 1610.488281 996.140625 C 1617 972.960938 1640.738281 957.5 1705.628906 933.570312 C 1777.550781 907.261719 1797.070312 891.800781 1796.890625 861.808594 C 1796.890625 851.128906 1795.828125 846.710938 1791.261719 836.589844 C 1784.398438 822.058594 1776.140625 814.140625 1764.179688 811.191406 C 1750.46875 807.699219 1738.859375 810.828125 1699.640625 828.859375 C 1662.191406 846.339844 1649 850.390625 1630.011719 850.390625 C 1611.71875 850.578125 1602.929688 847.269531 1587.28125 834.75 C 1562.488281 814.691406 1563.539062 791.691406 1590.269531 769.421875 C 1606.800781 755.808594 1625.789062 744.761719 1693.320312 709.609375 C 1758.730469 675.570312 1786.871094 659.191406 1805.148438 644.460938 C 1820.449219 632.320312 1834.171875 616.679688 1840.5 604.351562 C 1845.769531 594.230469 1846.300781 591.648438 1846.300781 577.480469 C 1846.300781 563.859375 1845.601562 560.371094 1841.199219 550.980469 C 1834.339844 536.261719 1815 515.28125 1801.988281 508.28125 C 1793.71875 504.058594 1788.980469 502.769531 1777.550781 502.398438 C 1753.28125 501.289062 1732.878906 510.679688 1702.289062 537.179688 C 1675.730469 560.179688 1654.28125 585.390625 1586.929688 672.25 C 1551.410156 717.890625 1518 753.230469 1502.699219 761.140625 C 1485.289062 770.160156 1476.851562 768.5 1465.070312 754.148438 C 1453.640625 739.980469 1452.230469 721.390625 1461.019531 695.441406 C 1467.179688 677.039062 1478.429688 655.511719 1505.339844 610.609375 C 1548.589844 538.28125 1558.96875 510.121094 1551.058594 486.75 C 1547.191406 475.53125 1540.148438 467.800781 1528.71875 461.730469 C 1514.480469 454.371094 1503.398438 454 1490.21875 460.988281 C 1470.171875 471.480469 1452.410156 495.769531 1414.601562 564.601562 C 1379.078125 629.011719 1364.480469 648.519531 1342.328125 660.660156 C 1326.320312 669.308594 1303.46875 663.789062 1293.089844 648.699219 C 1285.710938 638.019531 1283.941406 629.011719 1285 606.929688 C 1285.878906 587.230469 1286.941406 582.269531 1309.269531 494.671875 C 1317.539062 462.28125 1320.351562 429.890625 1316.128906 416.269531 C 1311.03125 400.261719 1301 390.511719 1284.648438 385.359375 C 1267.769531 380.199219 1256.519531 382.410156 1245.089844 393.449219 C 1231.550781 406.519531 1224.511719 424.371094 1213.078125 476.078125 C 1204.289062 516.019531 1199.191406 533.5 1192.328125 547.671875 C 1181.78125 569.378906 1168.421875 579.320312 1149.78125 579.320312 C 1136.769531 579.320312 1127.96875 576.371094 1120.058594 569.75 C 1103.179688 555.03125 1100.011719 530.179688 1107.21875 467.980469 C 1109.160156 449.769531 1111.089844 423.628906 1111.089844 410.019531 C 1111.269531 386.828125 1110.910156 384.429688 1106.519531 374.679688 C 1100.191406 360.328125 1091.21875 354.25 1075.390625 353.339844 C 1059.570312 352.410156 1049.539062 355.539062 1041.628906 363.820312 C 1027.390625 378.730469 1027.738281 401.921875 1043.390625 467.980469 C 1055.519531 520.058594 1058.511719 539.390625 1055.878906 553.558594 C 1053.410156 567.359375 1049.191406 573.800781 1039.171875 579.320312 C 1031.078125 583.558594 1028.800781 583.921875 1007.519531 583.921875 C 988 583.738281 983.25 583.179688 974.632812 579.691406 C 936.828125 563.859375 910.625 520.980469 892.339844 444.609375 C 885.832031 418.109375 882.84375 401.921875 871.238281 333.640625 C 856.289062 245.121094 849.609375 217.339844 836.066406 188.078125 C 826.222656 166.730469 815.671875 153.480469 802.480469 145.929688 C 794.746094 141.519531 790.523438 140.601562 778.917969 140.050781 C 770.300781 139.679688 761.332031 140.601562 755.707031 142.25 Z M 755.707031 142.25  M 1852.460938 773.46875 C 1841.730469 776.960938 1830.828125 787.089844 1825.378906 798.679688 C 1809.199219 832.730469 1835.398438 873.03125 1871.800781 869.53125 C 1884.640625 868.429688 1894.128906 863.089844 1903.269531 852.421875 C 1919.980469 832.539062 1919.28125 806.589844 1901.691406 786.539062 C 1889.210938 772.550781 1870.738281 767.578125 1852.460938 773.46875 Z M 1852.460938 773.46875  M 40.015625 846.339844 C 18.035156 850.578125 0.800781 871.929688 0.800781 894.929688 C 0.800781 913.328125 13.109375 932.648438 29.113281 940.019531 C 54.433594 951.238281 84.328125 937.808594 92.945312 911.121094 C 104.550781 875.789062 74.832031 839.539062 40.015625 846.339844 Z M 40.015625 846.339844  M 2033.578125 1194.160156 C 1985.921875 1197.289062 1885.871094 1209.800781 1885.871094 1212.558594 C 1885.871094 1215.5 1981.699219 1256.175781 2027.421875 1272.367188 C 2100.398438 1298.5 2150.519531 1309.175781 2190.78125 1307.703125 C 2222.078125 1306.414062 2238.089844 1298.683594 2247.578125 1279.914062 C 2252.148438 1270.898438 2251.800781 1248.628906 2246.878906 1238.871094 C 2235.980469 1217.53125 2207.839844 1203.539062 2161.589844 1196.730469 C 2137.320312 1193.058594 2069.101562 1191.769531 2033.578125 1194.160156 Z M 2033.578125 1194.160156  M 305.894531 1550.066406 C 191.769531 1565.523438 112.113281 1585.582031 61.46875 1611.53125 C 37.203125 1624.046875 21.726562 1636.375 14.164062 1649.257812 C -0.429688 1673.917969 12.40625 1708.699219 38.960938 1716.796875 C 79.226562 1728.941406 154.492188 1695.816406 259.292969 1619.996094 C 282.859375 1602.882812 331.742188 1564.421875 348.097656 1550.25 L 353.371094 1545.648438 L 345.457031 1545.648438 C 341.0625 1545.832031 323.300781 1547.675781 305.894531 1550.066406 Z M 305.894531 1550.066406 ";
const INK_BLOT_CENTER = { x: 1125.859375, y: 1123.3964839999999 };
const INK_BLOT_NATIVE_RADIUS = 1127.5126955;

export class InkRenderer {
  private readonly context: CanvasRenderingContext2D;
  private sprites: HTMLCanvasElement[] = [];
  private readonly pencilPath = new Path2D(PENCIL_PATH_D);
  private readonly penPath = new Path2D(PEN_PATH_D);
  private readonly inkBlotPath = new Path2D(INK_BLOT_PATH_D);
  private dpr = 1;
  private colors = { ink: "#141412", soft: "#6e6d66", wash: "#a3a29a" };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Ink Ambient requires a 2D canvas context");
    this.context = context;
    this.rebuildSprites();
  }

  resize(width: number, height: number, dpr: number): void {
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  rebuildSprites(): void {
    if (typeof document === "undefined") return;
    const style = getComputedStyle(document.documentElement);
    this.colors = {
      ink: style.getPropertyValue("--ink").trim() || "#141412",
      soft: style.getPropertyValue("--grey-1").trim() || "#6e6d66",
      wash: style.getPropertyValue("--grey-2").trim() || "#a3a29a",
    };
    this.sprites = [0, 1].map((variant) => this.createSprite(variant));
  }

  clear(width: number, height: number): void {
    this.context.clearRect(0, 0, width, height);
  }

  draw(
    objects: readonly InkObject[],
    effects: readonly InkEffect[],
    obstacles: readonly Rect[],
    width: number,
    height: number,
    now: number,
    config: Readonly<SimConfig> = DEFAULT_SIM_CONFIG,
  ): void {
    const trail = trailScale(config);
    this.context.save();
    this.context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.context.clearRect(0, 0, width, height);
    this.context.globalCompositeOperation = "source-over";

    for (const effect of effects) {
      if (effect.type === "splat") this.drawSplat(effect, obstacles);
      else if (effect.type === "ripple") this.drawRipple(effect, obstacles);
      else this.drawBurst(effect, obstacles);
    }

    for (const object of objects) {
      if (object.opacity <= 0) continue;
      const fadeMultiplier = renderedOpacityMultiplier(object, config.starveSeconds);
      if (fadeMultiplier <= 0) continue;
      this.drawTrail(object, obstacles, fadeMultiplier, trail);
      const renderedRadius = object.radius * Math.max(object.scale.x, object.scale.y);
      const opacity = obstacleOpacity(
        { position: object.position, radius: renderedRadius },
        obstacles,
      );
      if (opacity <= 0) continue;
      // sprites[0] = pencil, sprites[1] = pen — same isPenLike predicate the
      // trail helpers use, so shape and trail styling always agree.
      const sprite = this.sprites[isPenLike(object) ? 1 : 0];
      this.context.save();
      this.context.globalAlpha = object.opacity * opacity * fadeMultiplier;
      this.context.translate(object.position.x, object.position.y);
      this.context.rotate(object.rotation);
      this.context.scale(
        (object.radius * 2 * object.scale.x) / SPRITE_SIZE,
        (object.radius * 2 * object.scale.y) / SPRITE_SIZE,
      );
      this.context.drawImage(sprite, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2);
      const baseAlpha = object.opacity * opacity * fadeMultiplier;
      if (object.huntingFlock) {
        const blink = (Math.sin((now / 1000) * FLOCK_BLINK_FREQUENCY) + 1) / 2;
        this.context.globalCompositeOperation = "source-atop";
        this.context.globalAlpha = baseAlpha * (1 - blink);
        this.context.fillStyle = PREDATOR_SPAWN_TINT_COLOR;
        this.context.fillRect(-SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
        this.context.globalAlpha = baseAlpha * blink;
        this.context.fillStyle = FLOCK_HUNT_BRIGHT_RED_COLOR;
        this.context.fillRect(-SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
      } else if (object.beingHunted) {
        this.context.globalCompositeOperation = "source-atop";
        this.context.globalAlpha = baseAlpha;
        this.context.fillStyle = PREY_SPAWN_TINT_COLOR;
        this.context.fillRect(-SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
      } else {
        const tintAlpha = clamp(
          1 - (now - object.spawnAt) / 1000 / SPAWN_TINT_DURATION_SECONDS,
          0,
          1,
        );
        if (tintAlpha > 0) {
          this.context.globalCompositeOperation = "source-atop";
          this.context.globalAlpha = baseAlpha * tintAlpha;
          this.context.fillStyle = isPenLike(object)
            ? PREDATOR_SPAWN_TINT_COLOR
            : PREY_SPAWN_TINT_COLOR;
          this.context.fillRect(-SPRITE_SIZE / 2, -SPRITE_SIZE / 2, SPRITE_SIZE, SPRITE_SIZE);
        }
      }
      this.context.restore();
    }
    this.context.restore();
  }

  private createSprite(variant: number): HTMLCanvasElement {
    const sprite = document.createElement("canvas");
    sprite.width = SPRITE_SIZE;
    sprite.height = SPRITE_SIZE;
    const context = sprite.getContext("2d");
    if (!context) return sprite;
    const center = SPRITE_SIZE / 2;
    // variant 0 = pencil (prey, softer graphite grey), variant 1 = pen (predator, bold ink)
    context.fillStyle = variant === 0 ? this.colors.soft : this.colors.ink;
    context.globalAlpha = 0.92;
    context.save();
    context.translate(center, center);
    context.rotate(SHAPE_TIP_ROTATION);
    if (variant === 0) {
      context.scale(PENCIL_SCALE, PENCIL_SCALE);
      context.translate(-PENCIL_CENTER.x, -PENCIL_CENTER.y);
      context.fill(this.pencilPath);
    } else {
      context.scale(PEN_SCALE, PEN_SCALE);
      context.translate(-PEN_CENTER.x, -PEN_CENTER.y);
      context.fill(this.penPath);
    }
    context.restore();
    return sprite;
  }

  // The trail is drawn as quadratic curves through the midpoints of its samples,
  // so fast drags bend smoothly instead of showing straight chords. Segments
  // whose alpha rounds to the same TRAIL_ALPHA_STEP band share one stroke: one
  // stroke per segment overlapped its round caps at every joint, which showed
  // as darker dots along the line.
  private drawTrail(
    object: InkObject,
    obstacles: readonly Rect[],
    fadeMultiplier: number,
    scale: number,
  ): void {
    if (object.trail.length === 0) return;
    const tip = tipPosition(object);
    const chain: Array<{ x: number; y: number; age: number }> = [
      ...object.trail,
      { x: tip.x, y: tip.y, age: 0 },
    ];
    const maxAge = trailMaxAge(object, scale);
    const baseWidth = object.radius * 0.1;
    const last = chain.length - 2;
    let band = 0;
    this.context.save();
    this.context.strokeStyle = isPenLike(object) ? this.colors.ink : this.colors.wash;
    this.context.lineCap = "round";
    this.context.lineJoin = "round";
    for (let index = 0; index <= last; index += 1) {
      const a = chain[index];
      const b = chain[index + 1];
      const lifeT = Math.min(1, Math.max(0, 1 - (a.age + b.age) / 2 / maxAge));
      const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const localOpacity =
        lifeT > 0
          ? obstacleOpacity({ position: midpoint, radius: object.radius * 0.3 }, obstacles)
          : 0;
      const alpha = object.opacity * 0.5 * lifeT * localOpacity * fadeMultiplier;
      const next = alpha <= 0.01 ? 0 : Math.max(1, Math.round(alpha / TRAIL_ALPHA_STEP));
      const from =
        index === 0 ? a : { x: (chain[index - 1].x + a.x) / 2, y: (chain[index - 1].y + a.y) / 2 };
      const to = index === last ? b : midpoint;
      if (next !== band) {
        if (band > 0) this.context.stroke();
        band = next;
        if (band > 0) {
          this.context.globalAlpha = band * TRAIL_ALPHA_STEP;
          this.context.lineWidth = Math.max(1, baseWidth * (0.4 + lifeT * 0.6));
          this.context.beginPath();
          this.context.moveTo(from.x, from.y);
        }
      }
      if (band > 0) this.context.quadraticCurveTo(a.x, a.y, to.x, to.y);
    }
    if (band > 0) this.context.stroke();
    this.context.restore();
  }

  private drawSplat(effect: InkEffect, obstacles: readonly Rect[]): void {
    if (
      obstacleOpacity(
        {
          position: { x: effect.x, y: effect.y },
          radius: effect.radius,
        } as InkObject,
        obstacles,
      ) <= 0
    )
      return;
    this.context.save();
    this.context.globalAlpha = effect.alpha;
    this.context.fillStyle = this.colors.soft;
    this.context.translate(effect.x, effect.y);
    this.context.rotate(effect.rotation);
    this.context.beginPath();
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8;
      const radius = effect.radius * (index % 2 ? 0.6 : 1);
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) this.context.moveTo(x, y);
      else this.context.lineTo(x, y);
    }
    this.context.closePath();
    this.context.fill();
    this.context.restore();
  }

  // Effects draw before objects, so the ring always sits under every pen and pencil.
  private drawRipple(effect: InkEffect, obstacles: readonly Rect[]): void {
    const t = Math.min(1, effect.age / effect.lifetime);
    const fraction =
      SPAWN_RIPPLE_START_RADIUS_FRACTION +
      (SPAWN_RIPPLE_END_RADIUS_FRACTION - SPAWN_RIPPLE_START_RADIUS_FRACTION) * easeOutCubic(t);
    const radius = effect.radius * fraction;
    // Fade like the object it came from (its own radius), not the whole ring,
    // so a ring that spawns near the nav still shows.
    const opacity = obstacleOpacity(
      { position: { x: effect.x, y: effect.y }, radius: effect.radius },
      obstacles,
    );
    const alpha = (1 - t) * SPAWN_RIPPLE_ALPHA * opacity;
    if (alpha <= 0.01) return;
    this.context.save();
    this.context.globalAlpha = alpha;
    this.context.strokeStyle = effect.color ?? this.colors.ink;
    this.context.lineWidth = SPAWN_RIPPLE_LINE_WIDTH;
    this.context.beginPath();
    this.context.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
    this.context.stroke();
    this.context.restore();
  }

  private drawBurst(effect: InkEffect, obstacles: readonly Rect[]): void {
    if (
      obstacleOpacity(
        {
          position: { x: effect.x, y: effect.y },
          radius: effect.radius,
        } as InkObject,
        obstacles,
      ) <= 0
    )
      return;
    const t = Math.min(1, effect.age / effect.lifetime);
    this.context.save();
    this.context.translate(effect.x, effect.y);

    const flashT = Math.min(1, t / 0.35);
    const flashAlpha = (1 - flashT) ** 2 * effect.alpha;
    if (flashAlpha > 0.01) {
      this.context.globalAlpha = flashAlpha;
      this.context.fillStyle = this.colors.ink;
      this.context.beginPath();
      this.context.arc(0, 0, effect.radius * 0.4 * (1 - flashT * 0.5), 0, Math.PI * 2);
      this.context.fill();
    }

    // Ink blot grows in (easeOutCubic, matching the old ring's timing) then
    // fades out over the effect's full lifetime.
    const blotScale = (effect.radius / INK_BLOT_NATIVE_RADIUS) * easeOutCubic(t);
    const blotAlpha = (1 - t) * effect.alpha;
    if (blotAlpha > 0.01 && blotScale > 0.001) {
      this.context.save();
      this.context.globalAlpha = blotAlpha;
      this.context.fillStyle = this.colors.ink;
      this.context.rotate(effect.rotation);
      this.context.scale(blotScale, blotScale);
      this.context.translate(-INK_BLOT_CENTER.x, -INK_BLOT_CENTER.y);
      this.context.fill(this.inkBlotPath);
      this.context.restore();
    }

    this.context.restore();
  }
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

const OCCLUSION_FADE_BAND = 14;

function obstacleOpacity(
  object: Pick<InkObject, "position" | "radius">,
  obstacles: readonly Rect[],
): number {
  let opacity = 1;
  for (const obstacle of obstacles) {
    const closestX = Math.max(obstacle.x, Math.min(object.position.x, obstacle.x + obstacle.width));
    const closestY = Math.max(
      obstacle.y,
      Math.min(object.position.y, obstacle.y + obstacle.height),
    );
    const distance = Math.hypot(object.position.x - closestX, object.position.y - closestY);
    const local = Math.min(1, Math.max(0, (distance - object.radius) / OCCLUSION_FADE_BAND));
    opacity = Math.min(opacity, local);
    if (opacity <= 0) return 0;
  }
  return opacity;
}
