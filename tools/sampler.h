// Native Node-API sampler. All IOKit and Mach calls run on a libuv worker.
#include <node_api.h>
#include <mach/mach.h>
#include <sys/sysctl.h>
#include <sys/socket.h>
#include <net/if.h>
#include <net/if_mib.h>
#include <stdlib.h>

typedef struct {double down,up;} Traffic;
typedef struct {
    napi_async_work work;
    napi_deferred deferred;
    int powerOnly;
    Readings sensor;
    Traffic net[2];
    double used,wired,compressed;
} Sample;

static Traffic traffic(const char *name){
    unsigned index=if_nametoindex(name);
    int mib[]={CTL_NET,PF_LINK,NETLINK_GENERIC,IFMIB_IFDATA,(int)index,IFDATA_GENERAL};
    struct ifmibdata data={0};
    size_t size=sizeof(data);
    if(!index||sysctl(mib,6,&data,&size,NULL,0)||size<sizeof(data)||
        strncmp(name,data.ifmd_name,IFNAMSIZ))return (Traffic){NAN,NAN};
    return (Traffic){data.ifmd_data.ifi_ibytes,data.ifmd_data.ifi_obytes};
}
static double memoryUsed(Sample *s){
    host_t host=mach_host_self();
    vm_statistics64_data_t vm={0};
    mach_msg_type_number_t count=HOST_VM_INFO64_COUNT;
    kern_return_t result=host_statistics64(host,HOST_VM_INFO64,(host_info64_t)&vm,&count);
    mach_port_deallocate(mach_task_self(),host);
    if(result!=KERN_SUCCESS||count<HOST_VM_INFO64_COUNT)return NAN;
    s->wired=(double)vm.wire_count*vm_page_size;
    s->compressed=(double)vm.compressor_page_count*vm_page_size;
    return ((double)vm.internal_page_count-vm.purgeable_count+vm.wire_count+
        vm.compressor_page_count)*vm_page_size;
}
static void collect(napi_env env,void *ptr){
    (void)env;
    Sample *s=ptr;
    if(s->powerOnly){
        io_connect_t conn=controller();
        s->sensor.power=watts(conn);
        if(conn)IOServiceClose(conn);
        return;
    }
    s->used=memoryUsed(s);
    s->net[0]=traffic("en0");
    s->net[1]=traffic("en1");
    s->sensor=sensors();
}
static void setNumber(napi_env env,napi_value obj,const char *key,double n){
    napi_value v;
    if(isfinite(n))napi_create_double(env,n,&v);
    else napi_get_null(env,&v);
    napi_set_named_property(env,obj,key,v);
}
static void finish(napi_env env,napi_status status,void *ptr){
    Sample *s=ptr;
    napi_value obj,net;
    napi_create_object(env,&obj);
    if(status==napi_ok)setNumber(env,obj,"power",s->sensor.power);
    if(status==napi_ok&&!s->powerOnly){
        setNumber(env,obj,"used",s->used);
        setNumber(env,obj,"wired",s->wired);
        setNumber(env,obj,"compressed",s->compressed);
        setNumber(env,obj,"renderer",s->sensor.renderer);
        setNumber(env,obj,"tiler",s->sensor.tiler);
        setNumber(env,obj,"coolest",s->sensor.coolest);
        setNumber(env,obj,"gpu",s->sensor.gpu);
        setNumber(env,obj,"temp",s->sensor.temp);
        setNumber(env,obj,"fan",s->sensor.fan);
        setNumber(env,obj,"hottest",s->sensor.hottest);
        setNumber(env,obj,"sensorCount",s->sensor.count);
        napi_create_object(env,&net);
        for(int i=0;i<2;i++){
            if(!isfinite(s->net[i].down)||!isfinite(s->net[i].up))continue;
            napi_value link;
            napi_create_object(env,&link);
            setNumber(env,link,"down",s->net[i].down);
            setNumber(env,link,"up",s->net[i].up);
            napi_set_named_property(env,net,i?"en1":"en0",link);
        }
        napi_set_named_property(env,obj,"net",net);
    }
    napi_resolve_deferred(env,s->deferred,obj);
    napi_delete_async_work(env,s->work);
    free(s);
}
static napi_value startSample(napi_env env,int powerOnly){
    Sample *s=calloc(1,sizeof(*s));
    if(s)s->powerOnly=powerOnly;
    napi_value promise,name;
    if(!s||napi_create_string_utf8(env,"macPanelSample",NAPI_AUTO_LENGTH,&name)!=napi_ok||
       napi_create_promise(env,&s->deferred,&promise)!=napi_ok||
       napi_create_async_work(env,NULL,name,collect,finish,s,&s->work)!=napi_ok||
       napi_queue_async_work(env,s->work)!=napi_ok){
        if(s&&s->work)napi_delete_async_work(env,s->work);
        free(s);
        napi_throw_error(env,NULL,"Cannot queue sampler");
        return NULL;
    }
    return promise;
}
static napi_value sample(napi_env env,napi_callback_info info){
    (void)info;return startSample(env,0);
}
static napi_value powerOnly(napi_env env,napi_callback_info info){
    (void)info;return startSample(env,1);
}
NAPI_MODULE_INIT(){
    napi_value fn;
    napi_create_function(env,"sample",NAPI_AUTO_LENGTH,sample,NULL,&fn);
    napi_set_named_property(env,exports,"sample",fn);
    napi_create_function(env,"power",NAPI_AUTO_LENGTH,powerOnly,NULL,&fn);
    napi_set_named_property(env,exports,"power",fn);
    return exports;
}
