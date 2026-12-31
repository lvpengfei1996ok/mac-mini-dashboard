// Read-only Apple Silicon telemetry. No fan mode or target changes.
#include <IOKit/IOKitLib.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
#include <math.h>
#include <string.h>
#include <stdint.h>

typedef struct {
    uint32_t key;
    uint8_t version[6];
    uint32_t limits[4];
    struct { uint32_t size,type; uint8_t attributes; } info;
    uint8_t result,status,command;
    uint32_t index;
    uint8_t data[32];
} SMCMessage;
_Static_assert(sizeof(SMCMessage)==80,"Unexpected SMC layout");

static uint32_t fourcc(const char *s) {
    return (uint32_t)s[0]<<24 | (uint32_t)s[1]<<16 | (uint32_t)s[2]<<8 | (uint32_t)s[3];
}
static int query(io_connect_t conn,SMCMessage *in,SMCMessage *out) {
    size_t length=sizeof(*out);
    memset(out,0,length);
    return IOConnectCallStructMethod(conn,2,in,sizeof(*in),out,&length)==KERN_SUCCESS &&
        length==sizeof(*out) && !out->result;
}
typedef struct {uint32_t key,type,size;} KeyInfo;
static double readKey(io_connect_t conn,const char *key,KeyInfo *cache) {
    SMCMessage in={.key=fourcc(key),.command=9},out;
    if(cache->key!=in.key){
        if(!query(conn,&in,&out)||!out.info.size||out.info.size>4)return NAN;
        *cache=(KeyInfo){in.key,out.info.type,out.info.size};
    }
    in.info.size=cache->size;
    uint32_t type=cache->type;
    in.command=5;
    if(!query(conn,&in,&out)){cache->key=0;return NAN;}
    if(type==fourcc("flt ")&&in.info.size==4){
        float f;memcpy(&f,out.data,sizeof(f));return f;
    }
    uint32_t n=0;
    for(unsigned j=0;j<in.info.size;j++)n=(n<<8)|out.data[j];
    if(type==fourcc("sp78"))return (int16_t)n/256.0;
    if(type==fourcc("fpe2"))return n/4.0;
    if(type==fourcc("ui32")||type==fourcc("ui16")||type==fourcc("ui8 "))return n;
    return NAN;
}
static double gpuNumber(CFDictionaryRef stats,CFStringRef name){
    CFNumberRef n=CFDictionaryGetValue(stats,name);
    double result=NAN;
    if(n&&CFGetTypeID(n)==CFNumberGetTypeID())CFNumberGetValue(n,kCFNumberDoubleType,&result);
    return result;
}
static double readGPU(double *renderer,double *tiler) {
    io_service_t gpu=IOServiceGetMatchingService(kIOMainPortDefault,IOServiceMatching("IOAccelerator"));
    if(!gpu)return NAN;
    CFTypeRef stats=IORegistryEntryCreateCFProperty(gpu,CFSTR("PerformanceStatistics"),kCFAllocatorDefault,0);
    IOObjectRelease(gpu);
    double result=NAN;
    if(stats && CFGetTypeID(stats)==CFDictionaryGetTypeID()){
        result=gpuNumber(stats,CFSTR("Device Utilization %"));
        if(renderer)*renderer=gpuNumber(stats,CFSTR("Renderer Utilization %"));
        if(tiler)*tiler=gpuNumber(stats,CFSTR("Tiler Utilization %"));
    }
    if(stats)CFRelease(stats);
    return result;
}
static io_connect_t controller(void){
    io_service_t svc=IOServiceGetMatchingService(kIOMainPortDefault,IOServiceMatching("AppleSMC"));
    if(!svc)return 0;
    io_connect_t connection=0;
    kern_return_t rc=IOServiceOpen(svc,mach_task_self(),0,&connection);
    IOObjectRelease(svc);
    return rc==KERN_SUCCESS?connection:0;
}
#ifndef PANEL_NODE
static double value(io_connect_t conn,const char *key) {
    KeyInfo info={0};
    return readKey(conn,key,&info);
}
static void showSensors(io_connect_t conn){
    double count=value(conn,"#KEY");
    printf("GPU %.1f%%, fan %.0f rpm, keys %.0f\n",readGPU(NULL,NULL),value(conn,"F0Ac"),count);
    for(unsigned i=0;i<count&&i<8192;i++){
        SMCMessage in={.command=8,.index=i},out;
        if(!query(conn,&in,&out))continue;
        uint32_t k=out.key;
        char name[5]={k>>24,k>>16,k>>8,k,0};
        if(name[0]=='T'&&strchr("pePCsSc",name[1]))printf("%s %.2f\n",name,value(conn,name));
    }
}
#endif
static double watts(io_connect_t conn){
    static _Thread_local KeyInfo power;
    return conn?readKey(conn,"PSTR",&power):NAN;
}
typedef struct {
    double gpu,fan,temp,hottest,power;
    unsigned count;
    double renderer,tiler,coolest;
} Readings;

static Readings sensors(void){
    io_connect_t conn=controller();
    // Apple M6 Mac18,5: only the Tp0* and Te0* sensors present on this host.
    // Never substitute board, power, storage or GPU readings for CPU temperature.
    const char *keys[]={
       "Te07","Te08","Te09","Te0c","Te0e","Te0f","Te0g","Te0h","Te0i",
       "Tp05","Tp07","Tp09","Tp0A","Tp0E","Tp0G","Tp0I","Tp0L","Tp0b",
       "Tp0d","Tp0g","Tp0j","Tp0m","Tp0o","Tp0r","Tp0t","Tp0u","Tp0w",
       "Tp0x","Tp0y","Tp0z"
    };
    // Immutable key metadata is cached per worker. Live measurements are always fresh.
    static _Thread_local KeyInfo meta[1+sizeof(keys)/sizeof(*keys)];
    unsigned count=0;
    double sum=0,peak=NAN,rpm=NAN,coolest=NAN;
    double power=watts(conn);
    if(conn){
        rpm=readKey(conn,"F0Ac",&meta[0]);
        for(size_t i=0;i<sizeof(keys)/sizeof(*keys);i++){
            double t=readKey(conn,keys[i],&meta[i+1]);
            if(!isfinite(t)||t<1||t>125)continue;
            if(!count||t>peak)peak=t;
            if(!count||t<coolest)coolest=t;
            sum+=t;
            count++;
        }
        IOServiceClose(conn);
    }
    double renderer=NAN,tiler=NAN;
    double gpu=readGPU(&renderer,&tiler);
    return (Readings){gpu,rpm,count?sum/count:NAN,peak,power,count,renderer,tiler,coolest};
}

#ifndef PANEL_NODE
static void metric(const char *label,double number,double low,double high) {
    printf("\"%s\":",label);
    if(isfinite(number)&&number>=low&&number<=high)printf("%.1f",number);
    else printf("null");
}
int main(int argc,char **argv){
    if(argc==2&&!strcmp(argv[1],"--power")){
        io_connect_t conn=controller();
        putchar('{');
        metric("power",watts(conn),0,500);
        puts("}");
        if(conn)IOServiceClose(conn);
        return 0;
    }
    if(argc==2&&!strcmp(argv[1],"--list")){
        io_connect_t conn=controller();
        if(!conn)return 1;
        showSensors(conn);
        IOServiceClose(conn);
        return 0;
    }
    Readings s=sensors();
    putchar('{');
    metric("gpu",s.gpu,0,100);
    putchar(',');
    metric("fan",s.fan,0,15000);
    putchar(',');
    metric("temp",s.temp,1,125);
    putchar(',');
    metric("hottest",s.hottest,1,125);
    putchar(',');
    metric("power",s.power,0,500);
    putchar(',');
    metric("renderer",s.renderer,0,100);
    putchar(',');
    metric("tiler",s.tiler,0,100);
    putchar(',');
    metric("coolest",s.coolest,1,125);
    printf(",\"sensorCount\":%u}\n",s.count);
    return 0;
}
#else
#include "sampler.h"
#endif
